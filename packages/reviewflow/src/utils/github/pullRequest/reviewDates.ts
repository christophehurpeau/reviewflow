import type { AccountInfo, PrFlowDates } from "@reviewflow/core";
import type { BotUsersContext } from "../isBotUser.ts";
import { checkIfUserIsBot } from "../isBotUser.ts";

export interface SubmittedReview {
  reviewer: Pick<AccountInfo, "id" | "login" | "type">;
  /** github's, in capitals: `APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED` */
  state: string;
  submittedAt: Date;
  /** the head it was submitted on; `null` when github no longer has it */
  commitId: string | null;
}

export type ReviewDates = Pick<PrFlowDates, "approvedAt" | "firstReviewedAt">;

export interface ToReviewDatesOptions {
  /** every review of the pull request, oldest first */
  reviews: readonly SubmittedReview[];
  authorId: number | undefined;
  /** the approvals that count, see `readCountedReviewerIds` */
  countedReviewerIds: ReadonlySet<number>;
  botUsersContext: BotUsersContext;
}

type PeopleReviewsOptions = Omit<ToReviewDatesOptions, "countedReviewerIds">;

/**
 * A bot reviews within minutes of the opening, and replying in a thread makes
 * the author a reviewer: neither is the review the pull request waits for.
 */
const selectPeopleReviews = ({
  reviews,
  authorId,
  botUsersContext,
}: PeopleReviewsOptions): SubmittedReview[] =>
  reviews.filter(
    ({ reviewer }) =>
      reviewer.id !== authorId && !checkIfUserIsBot(botUsersContext, reviewer),
  );

/**
 * How many commits people requested changes on: two requests on the same one
 * send the pull request back once. Github forgets what a dismissed review
 * asked for, so one dismissed no longer counts. `undefined` without a review.
 */
export const countTimesSentBack = (
  options: PeopleReviewsOptions,
): number | undefined => {
  if (options.reviews.length === 0) return undefined;
  const commitIds = selectPeopleReviews(options)
    .filter(({ state }) => state === "CHANGES_REQUESTED")
    .map(({ commitId }) => commitId);
  const knownCommitIds = commitIds.filter((commitId) => commitId !== null);
  return (
    new Set(knownCommitIds).size + (commitIds.length - knownCommitIds.length)
  );
};

/**
 * Replays the decisions: approved from the moment one counted approval stands
 * and nobody requests changes, until that ends. Github rewrites a dismissed
 * review as `DISMISSED` in place, so a dismissed approval never stood.
 */
const findApprovedAt = ({
  reviews,
  countedReviewerIds,
}: ToReviewDatesOptions): Date | undefined => {
  const approverIds = new Set<number>();
  const changesRequesterIds = new Set<number>();
  let approvedAt: Date | undefined;

  for (const { reviewer, state, submittedAt } of reviews) {
    if (state === "COMMENTED") continue;
    approverIds.delete(reviewer.id);
    changesRequesterIds.delete(reviewer.id);
    if (state === "CHANGES_REQUESTED") changesRequesterIds.add(reviewer.id);
    if (state === "APPROVED" && countedReviewerIds.has(reviewer.id)) {
      approverIds.add(reviewer.id);
    }

    const isApproved = approverIds.size > 0 && changesRequesterIds.size === 0;
    approvedAt = isApproved ? (approvedAt ?? submittedAt) : undefined;
  }

  return approvedAt;
};

/** What the reviews of a pull request date, computed whole: a missed webhook leaves no gap. */
export const toReviewDates = (options: ToReviewDatesOptions): ReviewDates => {
  const firstReviewedAt = selectPeopleReviews(options)[0]?.submittedAt;
  const approvedAt = findApprovedAt(options);
  return {
    ...(firstReviewedAt ? { firstReviewedAt } : {}),
    ...(approvedAt ? { approvedAt } : {}),
  };
};
