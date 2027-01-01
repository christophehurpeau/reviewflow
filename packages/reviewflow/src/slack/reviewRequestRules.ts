import type { ReviewersGroupedByState, ReviewflowPr } from "@reviewflow/core";

export interface RequestedViewer {
  id: number;
  teamIds: readonly number[];
}

// absent on the oldest documents
const readReviews = (pr: ReviewflowPr): Partial<ReviewersGroupedByState> => {
  const reviews: Partial<ReviewersGroupedByState> | undefined = pr.reviews;
  return reviews ?? {};
};

const isRequestedByName = (pr: ReviewflowPr, { id }: RequestedViewer) =>
  readReviews(pr).reviewRequested?.some((user) => user.id === id) ?? false;

const isRequestedByTeam = (pr: ReviewflowPr, { teamIds }: RequestedViewer) =>
  readReviews(pr).teamReviewRequested?.some(({ id }) => teamIds.includes(id)) ??
  false;

export const isReviewRequested = (
  pr: ReviewflowPr,
  viewer: RequestedViewer,
): boolean => isRequestedByName(pr, viewer) || isRequestedByTeam(pr, viewer);

/** `hasDecided` of the review request messages: a comment alone does not count */
export const hasDecided = (
  pr: ReviewflowPr,
  { id }: RequestedViewer,
): boolean =>
  readReviews(pr).reviewed?.some(
    (review) => review.id === id && !!review.endedAt,
  ) ?? false;

/** `canDecline` of the review request messages: a team's request would stay */
export const canDecline = (
  pr: ReviewflowPr,
  viewer: RequestedViewer,
): boolean => isRequestedByName(pr, viewer) && !isRequestedByTeam(pr, viewer);
