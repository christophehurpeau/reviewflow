import type {
  MyPrsList,
  PrSummary,
  ReviewProgress,
  ViewerReviewRequest,
} from "./Pr.ts";

/** the actions a dialog confirms */
export type PrRowDialogAction = "decline" | "merge" | "requestReview";

export type ReviewRequestAction = "reviewChanges" | "startReview";

export type PrRowAction =
  | Exclude<PrRowDialogAction, "decline">
  | ReviewRequestAction
  | "enableAutoMerge";

const reviewRequestActions: Record<ReviewProgress, ReviewRequestAction | null> =
  {
    decided: "reviewChanges",
    // nothing left to start, and no decision to compare the changes with
    started: null,
    none: "startReview",
  };

/** The main action on a review asked from the viewer: declining comes beside it. */
export const selectReviewRequestAction = ({
  viewerReviewProgress = "none",
}: Pick<
  ViewerReviewRequest,
  "viewerReviewProgress"
>): ReviewRequestAction | null => reviewRequestActions[viewerReviewProgress];

/** whether a row listed there is a review asked from the viewer */
export const isReviewRequestBucket = (bucket: MyPrsList): boolean =>
  bucket === "requested-reviews" || bucket === "re-requested-reviews";

interface SelectPrRowActionOptions {
  /** where the row is listed */
  bucket: MyPrsList;
  currentUserId: number | undefined;
}

/**
 * The main action a pull request's row offers the viewer. A merge and a review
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
    viewerReviewProgress,
  }: Pick<
    PrSummary,
    | "assignees"
    | "canEnableAutoMerge"
    | "checks"
    | "creator"
    | "isReadyToMerge"
    | "lintFailed"
    | "reviewersToAskAgain"
    | "viewerReviewProgress"
  >,
  { bucket, currentUserId }: SelectPrRowActionOptions,
): PrRowAction | null => {
  if (isReviewRequestBucket(bucket)) {
    return selectReviewRequestAction({
      // the bucket tells it where an older server does not
      viewerReviewProgress:
        bucket === "requested-reviews"
          ? "none"
          : (viewerReviewProgress ?? "started"),
    });
  }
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
