import type { ReviewProgress } from "@reviewflow/modules";
import type { ReviewersGroupedByState } from "../models/ReviewersGroupedByState.ts";
import type { ReviewflowPr } from "../mongo.ts";

/**
 * How far a reviewer went, whatever their login was then and through a new
 * request, which keeps `endedAt`. A comment alone is no decision: "Start the
 * review" posts one before anything is read.
 */
export const getReviewProgress = (
  pr: Pick<ReviewflowPr, "reviews">,
  reviewerId: number,
): ReviewProgress => {
  // absent on the oldest documents
  const reviews = pr.reviews as Partial<ReviewersGroupedByState> | undefined;
  const review = reviews?.reviewed?.find(({ id }) => id === reviewerId);
  if (!review) return "none";
  return review.endedAt ? "decided" : "started";
};
