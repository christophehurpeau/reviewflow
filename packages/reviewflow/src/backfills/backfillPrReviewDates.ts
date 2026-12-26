import type {
  AccountOptionsDocument,
  ReviewersGroupedByState,
  ReviewflowPr,
} from "@reviewflow/core";
import type { BotUsersContext } from "../utils/github/isBotUser.ts";
import { checkIfUserIsBot } from "../utils/github/isBotUser.ts";
import { toReviewDates } from "../utils/github/pullRequest/reviewDates.ts";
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
  "_id" | "creator" | "flowDates" | "isMerged" | "pr" | "updated"
> & {
  /** absent on the oldest documents */
  reviews?: Partial<ReviewersGroupedByState>;
};

type RepairedDate = "approvedAt" | "firstReviewedAt" | "readyAt";

interface Candidate {
  stored: StoredPr;
  missing: RepairedDate[];
}

export interface BackfillPrReviewDatesReport extends RepositoryReport {
  /** what was written, or would be in a dry run; one document can count in several */
  firstReviews: number;
  approvals: number;
  readyDates: number;
}

export type BackfillPrReviewDatesOptions = BackfillOptions<
  GraphqlOctokit,
  BackfillPrReviewDatesReport
>;

const reportNames = {
  firstReviewedAt: "firstReviews",
  approvedAt: "approvals",
  readyAt: "readyDates",
} as const satisfies Record<RepairedDate, keyof BackfillPrReviewDatesReport>;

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
 * Only what github can fill: a pull request nobody reviewed lacks no date, so
 * it is not read again at each run.
 */
const findMissingDates = (
  { creator, flowDates, isMerged, reviews = {} }: StoredPr,
  botUsersContext: BotUsersContext,
): RepairedDate[] => {
  const { firstReviewedAt, approvedAt, readyAt, closedAt } = flowDates!;
  const isReviewedByPerson = listStoredReviewers(reviews).some(
    (reviewer) =>
      reviewer.id !== creator?.id &&
      !checkIfUserIsBot(botUsersContext, reviewer),
  );
  const isApproved =
    !!reviews.approved?.length && !reviews.changesRequested?.length;
  // one set by an event received after the merge is not the real one
  const isReadyDateKnown = readyAt && (!closedAt || readyAt <= closedAt);

  const missing: RepairedDate[] = [];
  if (!firstReviewedAt && isReviewedByPerson) missing.push("firstReviewedAt");
  if (!approvedAt && isApproved) missing.push("approvedAt");
  if (!isReadyDateKnown && isMerged) missing.push("readyAt");
  return missing;
};

type PrReviewDatesRun = RepositoryRun<
  GraphqlOctokit,
  BackfillPrReviewDatesReport
>;

interface RepairDatesOptions {
  run: PrReviewDatesRun;
  candidate: Candidate;
  facts: ReviewFacts;
  botUsersContext: BotUsersContext;
}

const repairDates = async ({
  run,
  candidate: { stored, missing },
  facts,
  botUsersContext,
}: RepairDatesOptions): Promise<void> => {
  const dates = {
    readyAt: facts.readyAt,
    ...toReviewDates({
      reviews: facts.reviews,
      authorId: facts.authorId,
      // those reviewflow counted at the time: the permissions may have changed
      countedApproverIds: new Set(
        stored.reviews?.approved?.map(({ id }) => id),
      ),
      botUsersContext,
    }),
  };
  const found = missing.filter((name) => dates[name]);
  if (found.length === 0) return;

  const isWritten = await writeRepair(run, stored, {
    $set: Object.fromEntries(
      found.map((name) => [`flowDates.${name}`, dates[name]]),
    ),
  });
  if (!isWritten) return;
  for (const name of found) run.report[reportNames[name]]++;
};

/**
 * Fills from github the dates the cycle times are measured with, on the pull
 * requests stored before reviewflow wrote them: the first review, the approval,
 * and when a merged pull request was ready if it is unknown. A pull request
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
          updated: 1,
        })
        .toArray();
      return storedPrs.flatMap((stored) => {
        const missing = findMissingDates(stored, botUsersContext);
        return missing.length > 0 ? [{ stored, missing }] : [];
      });
    },
    createReport: (report) => ({
      ...report,
      firstReviews: 0,
      approvals: 0,
      readyDates: 0,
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
            await repairDates({ run, candidate, facts, botUsersContext });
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
