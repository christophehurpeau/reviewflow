import type { MyPrsList, PrSummary } from "./Pr.ts";

/** the actions a dialog confirms */
export type PrRowDialogAction = "merge" | "requestReview";

export type PrRowAction = PrRowDialogAction | "enableAutoMerge" | "startReview";

interface SelectPrRowActionOptions {
  /** where the row is listed */
  bucket: MyPrsList;
  currentUserId: number | undefined;
}

/**
 * The one action a pull request's row offers the viewer. A merge and a review
 * request are offered to its author and its assignees, an auto-merge to its author only: an
 * assignee's would merge in their name. Ready to merge speaks of the reviews
 * only: while the checks do not pass, the auto-merge waits for them. Asking
 * again who requested changes comes before an auto-merge, which waits for it.
 */
export const selectPrRowAction = (
  {
    assignees,
    canEnableAutoMerge,
    checks,
    creator,
    isReadyToMerge,
    lintFailed,
    reviewersToAskAgain,
  }: Pick<
    PrSummary,
    | "assignees"
    | "canEnableAutoMerge"
    | "checks"
    | "creator"
    | "isReadyToMerge"
    | "lintFailed"
    | "reviewersToAskAgain"
  >,
  { bucket, currentUserId }: SelectPrRowActionOptions,
): PrRowAction | null => {
  if (bucket === "requested-reviews") return "startReview";
  if (currentUserId === undefined) return null;

  const isAuthor = creator?.id === currentUserId;
  const isAssignee = assignees.some(({ id }) => id === currentUserId);
  // an assignee can have requested the changes, and cannot ask themselves
  const canAskAgain = reviewersToAskAgain.some(
    ({ id }) => id !== currentUserId,
  );
  if (canAskAgain && (isAuthor || isAssignee)) return "requestReview";

  const isMergeOffered = isReadyToMerge && (isAuthor || isAssignee);
  const isAutoMergeOffered =
    isAuthor &&
    canEnableAutoMerge &&
    (bucket === "ready-to-merge" || bucket === "waiting-for-review");
  const waitsForChecks =
    lintFailed ||
    checks.conclusion === "in-progress" ||
    checks.conclusion === "failed";

  if (isMergeOffered && !(isAutoMergeOffered && waitsForChecks)) return "merge";
  return isAutoMergeOffered ? "enableAutoMerge" : null;
};
