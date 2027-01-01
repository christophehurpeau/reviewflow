import type { ReviewflowPr } from "@reviewflow/core";

/** the bot asks them by itself no more, until a person does: see `updateReviews` */
export const hasDeclinedReview = (
  { reviewDeclines }: Pick<ReviewflowPr, "reviewDeclines">,
  reviewerId: number,
): boolean => !!reviewDeclines?.[reviewerId];
