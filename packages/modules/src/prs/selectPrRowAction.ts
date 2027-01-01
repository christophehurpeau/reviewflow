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

type PrOwners = Pick<PrSummary, "assignees" | "creator">;

const isAuthor = ({ creator }: PrOwners, userId: number): boolean =>
  creator?.id === userId;

const isAuthorOrAssignee = (pr: PrOwners, userId: number): boolean =>
  isAuthor(pr, userId) || pr.assignees.some(({ id }) => id === userId);

export const isMergeOffered = (
  pr: PrOwners & Pick<PrSummary, "isReadyToMerge">,
  userId: number,
): boolean => pr.isReadyToMerge && isAuthorOrAssignee(pr, userId);

export const isReviewRequestOffered = (
  pr: PrOwners & Pick<PrSummary, "reviewersToAskAgain">,
  userId: number,
): boolean =>
  isAuthorOrAssignee(pr, userId) &&
  // an assignee can have requested the changes, and cannot ask themselves
  pr.reviewersToAskAgain.some(({ id }) => id !== userId);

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
  pr: Pick<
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
  const { canEnableAutoMerge, checks, lintFailed, viewerReviewProgress } = pr;
  if (isReviewRequestBucket(bucket)) {
    return selectReviewRequestAction({
      // a row can change before its bucket, trusted only with an older server
      viewerReviewProgress:
        viewerReviewProgress ??
        (bucket === "requested-reviews" ? "none" : "started"),
    });
  }
  if (currentUserId === undefined) return null;

  if (isReviewRequestOffered(pr, currentUserId)) return "requestReview";

  const isAutoMergeOffered =
    isAuthor(pr, currentUserId) &&
    canEnableAutoMerge &&
    (bucket === "ready-to-merge" || bucket === "waiting-for-review");
  const waitsForChecks =
    lintFailed ||
    checks.conclusion === "in-progress" ||
    checks.conclusion === "failed";

  if (
    isMergeOffered(pr, currentUserId) &&
    !(isAutoMergeOffered && waitsForChecks)
  ) {
    return "merge";
  }
  return isAutoMergeOffered ? "enableAutoMerge" : null;
};
