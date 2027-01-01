import type { ReviewflowPr } from "../mongo.ts";

/**
 * Whether the reviewer posted why they decline the request pending now: one
 * left by an earlier request does not count.
 */
export const hasPostedDeclineReason = (
  { reviewDeclines, reviews }: Pick<ReviewflowPr, "reviewDeclines" | "reviews">,
  reviewerId: number,
): boolean => {
  const postedAt = reviewDeclines?.[reviewerId];
  if (!postedAt) return false;
  // absent on the oldest documents
  const requestedAt = (
    reviews as Partial<ReviewflowPr["reviews"]> | undefined
  )?.reviewRequested?.find(({ id }) => id === reviewerId)?.requestedAt;
  return !requestedAt || requestedAt <= postedAt;
};
