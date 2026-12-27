import type {
  AccountOptionsDocument,
  ReviewerReview,
  ReviewersGroupedByState,
  ReviewflowPr,
} from "@reviewflow/core";
import type { BotUsersContext } from "../utils/github/isBotUser.ts";
import { checkIfUserIsBot } from "../utils/github/isBotUser.ts";
import {
  countTimesSentBack,
  toReviewDates,
} from "../utils/github/pullRequest/reviewDates.ts";
import type { SubmittedReview } from "../utils/github/pullRequest/reviewDates.ts";
import {
  RateLimitReserveError,
  backfillRepositories,
  isUnderReserve,
  writeRepair,
} from "./backfillRepositories.ts";
import type {
  BackfillOptions,
  RepositoryReport,
  RepositoryRun,
} from "./backfillRepositories.ts";
import type { GraphqlOctokit, ReviewFacts } from "./readReviewFacts.ts";
import { readReviewFacts } from "./readReviewFacts.ts";

const pullRequestsPerRequest = 50;

type StoredPr = Pick<
  ReviewflowPr,
  | "_id"
  | "creator"
  | "flowDates"
  | "isMerged"
  | "pr"
  | "sentBackCount"
  | "updated"
> & {
  /** absent on the oldest documents */
  reviews?: Partial<ReviewersGroupedByState>;
};

type RepairedField =
  | "flowDates.approvedAt"
  | "flowDates.firstReviewedAt"
  | "flowDates.readyAt"
  | "reviews.reviewed"
  | "sentBackCount";

interface Candidate {
  stored: StoredPr;
  missing: RepairedField[];
}

export interface BackfillPrReviewDatesReport extends RepositoryReport {
  /** what was written, or would be in a dry run; one document can count in several */
  firstReviews: number;
  approvals: number;
  readyDates: number;
  /** who reviewed, and when first */
  reviewers: number;
  sentBackCounts: number;
}

export type BackfillPrReviewDatesOptions = BackfillOptions<
  GraphqlOctokit,
  BackfillPrReviewDatesReport
>;

const reportNames = {
  "flowDates.firstReviewedAt": "firstReviews",
  "flowDates.approvedAt": "approvals",
  "flowDates.readyAt": "readyDates",
  "reviews.reviewed": "reviewers",
  sentBackCount: "sentBackCounts",
} as const satisfies Record<RepairedField, keyof BackfillPrReviewDatesReport>;

/** as stored: a review request replaces the state its reviewer had reached */
const listStoredReviewers = ({
  approved = [],
  changesRequested = [],
  dismissed = [],
  commented = [],
  reviewRequested = [],
  reviewed = [],
}: Partial<ReviewersGroupedByState>) => [
  ...approved,
  ...changesRequested,
  ...dismissed,
  ...commented,
  ...reviewRequested.filter(({ id }) =>
    reviewed.some((review) => review.id === id),
  ),
];

/**
 * Only what github can fill: a pull request nobody reviewed lacks nothing, so
 * it is not read again at each run.
 */
const findMissingFields = (
  { creator, flowDates, isMerged, reviews = {}, sentBackCount }: StoredPr,
  botUsersContext: BotUsersContext,
): RepairedField[] => {
  const { firstReviewedAt, approvedAt, readyAt, closedAt } = flowDates!;
  const reviewers = listStoredReviewers(reviews);
  const isReviewedByPerson = reviewers.some(
    (reviewer) =>
      reviewer.id !== creator?.id &&
      !checkIfUserIsBot(botUsersContext, reviewer),
  );
  const isApproved =
    !!reviews.approved?.length && !reviews.changesRequested?.length;
  // one set by an event received after the merge is not the real one
  const isReadyDateKnown = readyAt && (!closedAt || readyAt <= closedAt);
  const isEveryReviewDated = reviewers.every(
    ({ id }) =>
      reviews.reviewed?.find((review) => review.id === id)?.firstSubmittedAt,
  );

  const missing: RepairedField[] = [];
  if (!firstReviewedAt && isReviewedByPerson) {
    missing.push("flowDates.firstReviewedAt");
  }
  if (!approvedAt && isApproved) missing.push("flowDates.approvedAt");
  if (!isReadyDateKnown && isMerged) missing.push("flowDates.readyAt");
  if (!isEveryReviewDated) missing.push("reviews.reviewed");
  if (sentBackCount === undefined && reviewers.length > 0) {
    missing.push("sentBackCount");
  }
  return missing;
};

/** as `getReviewsState` dates them for the webhooks */
const toReviewerReviews = (
  reviews: readonly SubmittedReview[],
): ReviewerReview[] =>
  [...Map.groupBy(reviews, ({ reviewer }) => reviewer.id).values()].map(
    (ofReviewer) => {
      const [first] = ofReviewer as [SubmittedReview, ...SubmittedReview[]];
      const lastDecision = ofReviewer.findLast(
        ({ state }) => state !== "COMMENTED",
      );
      return {
        ...first.reviewer,
        ...(lastDecision ? { endedAt: lastDecision.submittedAt } : {}),
        firstSubmittedAt: first.submittedAt,
        submittedAt: ofReviewer.at(-1)!.submittedAt,
      };
    },
  );

type PrReviewDatesRun = RepositoryRun<
  GraphqlOctokit,
  BackfillPrReviewDatesReport
>;

interface RepairOptions {
  run: PrReviewDatesRun;
  candidate: Candidate;
  facts: ReviewFacts;
  botUsersContext: BotUsersContext;
}

const repairPr = async ({
  run,
  candidate: { stored, missing },
  facts,
  botUsersContext,
}: RepairOptions): Promise<void> => {
  const { authorId, readyAt, reviews } = facts;
  const { firstReviewedAt, approvedAt } = toReviewDates({
    reviews,
    authorId,
    // those reviewflow counted at the time: the permissions may have changed
    countedReviewerIds: new Set(stored.reviews?.approved?.map(({ id }) => id)),
    botUsersContext,
  });
  const values: Record<RepairedField, unknown> = {
    "flowDates.firstReviewedAt": firstReviewedAt,
    "flowDates.approvedAt": approvedAt,
    "flowDates.readyAt": readyAt,
    "reviews.reviewed":
      reviews.length > 0 ? toReviewerReviews(reviews) : undefined,
    sentBackCount: countTimesSentBack({ reviews, authorId, botUsersContext }),
  };
  const found = missing.filter((field) => values[field] !== undefined);
  if (found.length === 0) return;

  const isWritten = await writeRepair(run, stored, {
    $set: Object.fromEntries(found.map((field) => [field, values[field]])),
  });
  if (!isWritten) return;
  for (const field of found) run.report[reportNames[field]]++;
};

/**
 * Fills from github what the stats read of the reviews, on the pull requests
 * stored before reviewflow wrote it: the first review, the approval, who
 * reviewed and when first, how many times it was sent back, and when a merged
 * pull request was ready if it is unknown. A pull request
 * without `flowDates` is left to `backfillPrFacts`, to run first.
 *
 * Only what is missing is written, and running it again resumes where it
 * stopped.
 */
export const backfillPrReviewDates = async (
  options: BackfillPrReviewDatesOptions,
): Promise<BackfillPrReviewDatesReport[]> => {
  const client = await options.mongoStores.connection.getConnection();
  const accountsOptions = await client
    .db()
    .collection<AccountOptionsDocument>("accountOptions")
    .find()
    .toArray();
  const toBotUsersContext = (accountId: number): BotUsersContext => {
    const stored = accountsOptions.find(({ _id }) => _id === accountId);
    return { options: { botUsers: stored?.options.botUsers ?? [] } };
  };

  return backfillRepositories<
    GraphqlOctokit,
    Candidate,
    BackfillPrReviewDatesReport
  >({
    ...options,
    findCandidates: async (prs, repository) => {
      const botUsersContext = toBotUsersContext(repository.account.id);
      const storedPrs = await prs
        .find({
          "repo.id": repository._id,
          "flowDates.createdAt": { $type: "date" },
        })
        .project<StoredPr>({
          creator: 1,
          flowDates: 1,
          isMerged: 1,
          pr: 1,
          reviews: 1,
          sentBackCount: 1,
          updated: 1,
        })
        .toArray();
      return storedPrs.flatMap((stored) => {
        const missing = findMissingFields(stored, botUsersContext);
        return missing.length > 0 ? [{ stored, missing }] : [];
      });
    },
    createReport: (report) => ({
      ...report,
      firstReviews: 0,
      approvals: 0,
      readyDates: 0,
      reviewers: 0,
      sentBackCounts: 0,
    }),
    repair: async (run, candidates) => {
      const { octokit, repository, report } = run;
      const botUsersContext = toBotUsersContext(repository.account.id);

      for (
        let start = 0;
        start < candidates.length;
        start += pullRequestsPerRequest
      ) {
        const end = start + pullRequestsPerRequest;
        const batch = candidates.slice(start, end);
        const { factsByNumber, rateLimit } = await readReviewFacts({
          octokit,
          repository,
          numbers: batch.map(({ stored }) => stored.pr.number),
        });

        for (const candidate of batch) {
          const facts = factsByNumber.get(candidate.stored.pr.number);
          if (facts) {
            await repairPr({ run, candidate, facts, botUsersContext });
          } else {
            report.skipped++;
          }
        }

        if (end < candidates.length && isUnderReserve(rateLimit)) {
          throw new RateLimitReserveError();
        }
      }
    },
  });
};
