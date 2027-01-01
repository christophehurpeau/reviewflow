import type { AccountInfo } from "../models/AccountInfo.ts";
import type { ReviewersGroupedByState } from "../models/ReviewersGroupedByState.ts";
import type { ReviewflowPr } from "../mongo.ts";

/**
 * Those whose request for changes stands and who may be asked again, commits
 * having been pushed since they decided. Bots are told apart by their GitHub
 * type only.
 */
export const getReviewersToAskAgain = ({
  isClosed,
  lastPushes,
  reviews,
}: Pick<
  ReviewflowPr,
  "isClosed" | "lastPushes" | "reviews"
>): AccountInfo[] => {
  if (isClosed) return [];
  const lastPushAt = Math.max(
    0,
    ...(lastPushes ?? []).map(({ at }) => at.getTime()),
  );
  // absent on the oldest documents
  const stored = reviews as ReviewersGroupedByState | undefined;
  return (stored?.changesRequested ?? []).filter(({ id, type }) => {
    if (type === "Bot") return false;
    const endedAt = stored!.reviewed?.find(
      (review) => review.id === id,
    )?.endedAt;
    return endedAt !== undefined && lastPushAt > endedAt.getTime();
  });
};
