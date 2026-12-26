import type { ReviewflowPr } from "@reviewflow/core";
import type { Update } from "liwi-mongo";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { toReviewDates } from "../../../utils/github/pullRequest/reviewDates.ts";
import type { ReviewDates } from "../../../utils/github/pullRequest/reviewDates.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";

const isSameDate = (a: Date | undefined, b: Date | undefined): boolean =>
  a?.getTime() === b?.getTime();

const toReviewDatesUpdate = ({
  firstReviewedAt,
  approvedAt,
}: ReviewDates): Update<ReviewflowPr> => ({
  $set: {
    ...(firstReviewedAt && { "flowDates.firstReviewedAt": firstReviewedAt }),
    ...(approvedAt && { "flowDates.approvedAt": approvedAt }),
  },
  $unset: {
    ...(!firstReviewedAt && { "flowDates.firstReviewedAt": true }),
    ...(!approvedAt && { "flowDates.approvedAt": true }),
  },
});

export interface StoreReviewDatesOptions {
  appContext: AppContext;
  repoContext: RepoContext;
  pullRequest: Pick<PullRequestWithDecentData, "user">;
  reviewflowPr: ReviewflowPr;
  reviewsState: ReviewsState;
  countedApproverIds: ReadonlySet<number>;
}

/**
 * Writes nothing on a document without `flowDates`: it would create the
 * object without its opening date.
 */
export const storeReviewDates = async ({
  appContext,
  repoContext,
  pullRequest,
  reviewflowPr,
  reviewsState,
  countedApproverIds,
}: StoreReviewDatesOptions): Promise<void> => {
  const { flowDates } = reviewflowPr;
  if (!flowDates) return;

  const { firstReviewedAt, approvedAt } = toReviewDates({
    reviews: reviewsState.submittedReviews,
    authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
    countedApproverIds,
    botUsersContext: repoContext,
  });
  if (
    isSameDate(flowDates.firstReviewedAt, firstReviewedAt) &&
    isSameDate(flowDates.approvedAt, approvedAt)
  ) {
    return;
  }

  reviewflowPr.flowDates = { ...flowDates, firstReviewedAt, approvedAt };
  await appContext.mongoStores.prs.partialUpdateOne(
    reviewflowPr,
    toReviewDatesUpdate({ firstReviewedAt, approvedAt }),
  );
};
