import type {
  AccountInfo,
  ReviewerRequest,
  ReviewersGroupedByState,
} from "@reviewflow/core";
import type {
  ReviewerWithState,
  ReviewsState,
} from "../../../utils/github/pullRequest/reviews";

const getKeyFromState = (
  state: ReviewerWithState["state"],
): Exclude<
  keyof ReviewersGroupedByState,
  "reviewed" | "teamReviewRequested"
> => {
  if (!state) return "commented";
  switch (state) {
    case "REVIEW_REQUESTED":
      return "reviewRequested";
    case "APPROVED":
      return "approved";
    case "CHANGES_REQUESTED":
      return "changesRequested";
    case "DISMISSED":
      return "dismissed";
    default:
      throw new Error(`Unexpected state: ${state as string}`);
  }
};
export function createEmptyReviews(): ReviewersGroupedByState {
  return {
    teamReviewRequested: [],
    reviewRequested: [],
    approved: [],
    changesRequested: [],
    dismissed: [],
    commented: [],
    reviewed: [],
  };
}

export interface ReceivedReviewRequest {
  reviewerId: number;
  at: Date;
  isByThisBot: boolean;
}

const createReviewerRequest = (
  reviewer: AccountInfo,
  previous: ReviewerRequest | undefined,
  requestedNow: ReceivedReviewRequest | undefined,
): ReviewerRequest => {
  if (requestedNow?.reviewerId === reviewer.id) {
    return {
      ...reviewer,
      requestedAt: requestedNow.at,
      ...(requestedNow.isByThisBot && { isRequestedByThisBot: true }),
    };
  }
  return {
    ...reviewer,
    ...(previous?.requestedAt && { requestedAt: previous.requestedAt }),
    ...(previous?.isRequestedByThisBot && { isRequestedByThisBot: true }),
  };
};

/**
 * `previous` carries over what github cannot return: when a pending request
 * was received, and whether reviewflow made it. `countedApproverIds` are the
 * approvals that count, from `readCountedApproverIds`: any other approval is
 * grouped as a comment. `requestedNow` is the request the event being handled
 * is about.
 */
export function groupReviewsState(
  reviewsState: Omit<ReviewsState, "submittedReviews">,
  previous: ReviewersGroupedByState | undefined,
  countedApproverIds: ReadonlySet<number>,
  requestedNow?: ReceivedReviewRequest,
): ReviewersGroupedByState {
  const reviews: ReviewersGroupedByState = createEmptyReviews();

  reviewsState.reviewersWithState.forEach(
    ({ state, review, authorAssociation, ...reviewer }) => {
      if (state === "REVIEW_REQUESTED") {
        reviews.reviewRequested.push(
          createReviewerRequest(
            reviewer,
            previous?.reviewRequested?.find(({ id }) => id === reviewer.id),
            requestedNow,
          ),
        );
      } else if (state === "APPROVED" && !countedApproverIds.has(reviewer.id)) {
        reviews.commented.push(reviewer);
      } else {
        reviews[getKeyFromState(state)].push(reviewer);
      }
      // a request replaces the state a reviewer had reached, so the fact that
      // they reviewed is recorded apart from the group they end up in
      if (review) {
        reviews.reviewed!.push({
          id: reviewer.id,
          login: reviewer.login,
          type: reviewer.type,
          ...review,
        });
      }
    },
  );

  reviews.teamReviewRequested = reviewsState.requestedTeam;

  return reviews;
}
