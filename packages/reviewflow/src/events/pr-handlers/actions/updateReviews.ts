import type { ReviewersGroupedByState, ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ReceivedReviewRequest } from "../utils/groupReviewsWithState.ts";
import { groupReviewsState } from "../utils/groupReviewsWithState.ts";

/**
 * A request found pending while the stored reviews had none was made since,
 * even when its event was lost. The bot asks nobody who declined, so one it is
 * not known to have made is a person's.
 */
const findDeclinesEndedByRequest = (
  { reviewDeclines, reviews: previous }: ReviewflowPr,
  { reviewRequested }: ReviewersGroupedByState,
): number[] =>
  Object.entries(reviewDeclines ?? {})
    .filter(([reviewerId, declinedAt]) => {
      const isReviewer = ({ id }: { id: number }): boolean =>
        id === Number(reviewerId);
      const request = reviewRequested.find(isReviewer);
      if (!request || request.isRequestedByThisBot) return false;
      // absent on the oldest documents
      const wasPending = (
        previous as Partial<ReviewersGroupedByState> | undefined
      )?.reviewRequested?.some(isReviewer);
      return (
        !wasPending ||
        (!!request.requestedAt && request.requestedAt > declinedAt)
      );
    })
    .map(([reviewerId]) => Number(reviewerId));

interface UpdateReviewsOptions {
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
  reviewsState: ReviewsState;
  countedReviewerIds: ReadonlySet<number>;
  requestedNow?: ReceivedReviewRequest;
}

/**
 * Updates the reviews of `reviewflowPr`, for the caller to store, and ends the
 * declines of those a person asked again.
 */
export const updateReviews = async ({
  appContext,
  reviewflowPr,
  reviewsState,
  countedReviewerIds,
  requestedNow,
}: UpdateReviewsOptions): Promise<void> => {
  const reviews = groupReviewsState(
    reviewsState,
    reviewflowPr.reviews,
    countedReviewerIds,
    requestedNow,
  );
  const endedIds = findDeclinesEndedByRequest(reviewflowPr, reviews);

  if (endedIds.length > 0) {
    // stored before the reviews: only the previous ones tell the request is new
    await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
      $unset: Object.fromEntries(
        endedIds.map((id) => [`reviewDeclines.${id}`, true]),
      ),
    });
    reviewflowPr.reviewDeclines = Object.fromEntries(
      Object.entries(reviewflowPr.reviewDeclines ?? {}).filter(
        ([id]) => !endedIds.includes(Number(id)),
      ),
    );
  }

  reviewflowPr.reviews = reviews;
};
