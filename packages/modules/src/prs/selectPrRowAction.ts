import type { MyPrsList, PrSummary } from "./Pr.ts";

export type PrRowAction = "enableAutoMerge" | "merge" | "startReview";

interface SelectPrRowActionOptions {
  /** where the row is listed */
  bucket: MyPrsList;
  currentUserId: number | undefined;
}

/**
 * The one action a pull request's row offers the viewer. A merge is offered to
 * its author and its assignees, an auto-merge to its author only: an
 * assignee's would merge in their name. Ready to merge speaks of the reviews
 * only: while the checks do not pass, the auto-merge waits for them.
 */
export const selectPrRowAction = (
  {
    assignees,
    canEnableAutoMerge,
    checks,
    creator,
    isReadyToMerge,
    lintFailed,
  }: Pick<
    PrSummary,
    | "assignees"
    | "canEnableAutoMerge"
    | "checks"
    | "creator"
    | "isReadyToMerge"
    | "lintFailed"
  >,
  { bucket, currentUserId }: SelectPrRowActionOptions,
): PrRowAction | null => {
  if (bucket === "requested-reviews") return "startReview";
  if (currentUserId === undefined) return null;

  const isAuthor = creator?.id === currentUserId;
  const isAssignee = assignees.some(({ id }) => id === currentUserId);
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
