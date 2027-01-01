import type { ReviewersGroupedByState, ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData.ts";
import type { ReceivedReviewRequest } from "../utils/groupReviewsWithState.ts";
import { groupReviewsState } from "../utils/groupReviewsWithState.ts";

interface FindEndedDeclinesOptions {
  reviewflowPr: ReviewflowPr;
  reviews: ReviewersGroupedByState;
  requestedReviewerIds: ReadonlySet<number>;
}

/**
 * A decline ends once its reviewer submits a review, or a person asks them
 * again. The bot asks nobody who declined, so a request it is not known to have
 * made is a person's. One pending while the stored reviews had none is either
 * new, its event lost, or read from an event older than its removal: only
 * GitHub tells them apart.
 */
const findEndedDeclines = ({
  reviewflowPr: { reviewDeclines, reviews: previous },
  reviews: { reviewRequested, reviewed },
  requestedReviewerIds,
}: FindEndedDeclinesOptions): number[] =>
  Object.entries(reviewDeclines ?? {})
    .map(([id, declinedAt]) => ({ reviewerId: Number(id), declinedAt }))
    .filter(({ reviewerId, declinedAt }) => {
      const isReviewer = ({ id }: { id: number }): boolean => id === reviewerId;
      const isSinceDecline = (date: Date | undefined): boolean =>
        !!date && date > declinedAt;

      if (isSinceDecline(reviewed?.find(isReviewer)?.submittedAt)) return true;

      const request = reviewRequested.find(isReviewer);
      if (!request || request.isRequestedByThisBot) return false;
      if (isSinceDecline(request.requestedAt)) return true;
      // absent on the oldest documents
      const wasPending = (
        previous as Partial<ReviewersGroupedByState> | undefined
      )?.reviewRequested?.some(isReviewer);
      return !wasPending && requestedReviewerIds.has(reviewerId);
    })
    .map(({ reviewerId }) => reviewerId);

interface UpdateReviewsOptions {
  appContext: AppContext;
  /** just read from GitHub, not the one of the event */
  pullRequest: PullRequestFromRestEndpoint;
  reviewflowPr: ReviewflowPr;
  reviewsState: ReviewsState;
  countedReviewerIds: ReadonlySet<number>;
  requestedNow?: ReceivedReviewRequest;
}

/**
 * Updates the reviews of `reviewflowPr`, for the caller to store, and ends the
 * declines that no longer hold.
 */
export const updateReviews = async ({
  appContext,
  pullRequest,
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
  const endedIds = findEndedDeclines({
    reviewflowPr,
    reviews,
    requestedReviewerIds: new Set(
      (pullRequest.requested_reviewers ?? []).map(({ id }) => Number(id)),
    ),
  });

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
