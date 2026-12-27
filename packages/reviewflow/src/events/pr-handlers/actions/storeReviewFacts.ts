import type { ReviewflowPr } from "@reviewflow/core";
import type { Update } from "liwi-mongo";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import {
  countTimesSentBack,
  toReviewDates,
} from "../../../utils/github/pullRequest/reviewDates.ts";
import type { ReviewDates } from "../../../utils/github/pullRequest/reviewDates.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";

const isSameDate = (a: Date | undefined, b: Date | undefined): boolean =>
  a?.getTime() === b?.getTime();

interface ReviewFacts extends ReviewDates {
  sentBackCount: number | undefined;
}

const toReviewFactsUpdate = ({
  firstReviewedAt,
  approvedAt,
  sentBackCount,
}: ReviewFacts): Update<ReviewflowPr> => ({
  $set: {
    ...(sentBackCount !== undefined && { sentBackCount }),
    ...(firstReviewedAt && { "flowDates.firstReviewedAt": firstReviewedAt }),
    ...(approvedAt && { "flowDates.approvedAt": approvedAt }),
  },
  $unset: {
    ...(!firstReviewedAt && { "flowDates.firstReviewedAt": true }),
    ...(!approvedAt && { "flowDates.approvedAt": true }),
  },
});

export interface StoreReviewFactsOptions {
  appContext: AppContext;
  repoContext: RepoContext;
  pullRequest: Pick<PullRequestWithDecentData, "user">;
  reviewflowPr: ReviewflowPr;
  reviewsState: ReviewsState;
  countedReviewerIds: ReadonlySet<number>;
}

/**
 * What the stats read of the reviews. Writes nothing on a document without
 * `flowDates`: it would create the object without its opening date.
 */
export const storeReviewFacts = async ({
  appContext,
  repoContext,
  pullRequest,
  reviewflowPr,
  reviewsState,
  countedReviewerIds,
}: StoreReviewFactsOptions): Promise<void> => {
  const { flowDates } = reviewflowPr;
  if (!flowDates) return;

  const reviewsOptions = {
    reviews: reviewsState.submittedReviews,
    authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
    botUsersContext: repoContext,
  };
  const { firstReviewedAt, approvedAt } = toReviewDates({
    ...reviewsOptions,
    countedReviewerIds,
  });
  const sentBackCount = countTimesSentBack(reviewsOptions);
  if (
    isSameDate(flowDates.firstReviewedAt, firstReviewedAt) &&
    isSameDate(flowDates.approvedAt, approvedAt) &&
    reviewflowPr.sentBackCount === sentBackCount
  ) {
    return;
  }

  reviewflowPr.flowDates = { ...flowDates, firstReviewedAt, approvedAt };
  reviewflowPr.sentBackCount = sentBackCount;
  await appContext.mongoStores.prs.partialUpdateOne(
    reviewflowPr,
    toReviewFactsUpdate({ firstReviewedAt, approvedAt, sentBackCount }),
  );
};
