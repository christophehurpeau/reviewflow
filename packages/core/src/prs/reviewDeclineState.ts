import type { ReviewDeclineState } from "@reviewflow/modules";
import type { ReviewflowPr } from "../mongo.ts";
import { hasPostedDeclineReason } from "./hasPostedDeclineReason.ts";

/** Where a user, member of these teams of the account, stands with declining. */
export const getReviewDeclineState = (
  pr: Pick<ReviewflowPr, "isClosed" | "reviewDeclines" | "reviews">,
  userId: number,
  teamIds: readonly number[],
): ReviewDeclineState => {
  // absent on the oldest documents
  const reviews = pr.reviews as Partial<ReviewflowPr["reviews"]> | undefined;
  const isUser = ({ id }: { id: number }): boolean => id === userId;

  if (pr.isClosed) return "closed";
  if (reviews?.teamReviewRequested?.some(({ id }) => teamIds.includes(id))) {
    return "requested-by-team";
  }
  if (!reviews?.reviewRequested?.some(isUser)) {
    return reviews?.reviewed?.some(isUser) ? "reviewed" : "not-requested";
  }
  return hasPostedDeclineReason(pr, userId)
    ? "reason-posted"
    : "requested-by-name";
};

/** the states with something left to decline */
export const isDeclinable = (state: ReviewDeclineState): boolean =>
  state === "requested-by-name" || state === "reason-posted";
