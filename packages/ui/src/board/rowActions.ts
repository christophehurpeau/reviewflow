import type {
  ReviewflowBoardPr,
  ReviewflowReviewProgress,
} from "@reviewflow/sdk";
import { reviewRequestBucketKeys } from "@reviewflow/sdk";

/** the actions a dialog confirms */
export type BoardConfirmedAction = "merge" | "requestReview";

export type BoardRowAction =
  | BoardConfirmedAction
  | "reviewChanges"
  | "startReview";

export interface BoardRowActions {
  main: BoardRowAction | null;
  canDecline: boolean;
}

/** a review asked again has been started before */
const progressOfBucket = (bucketKey: string): ReviewflowReviewProgress =>
  bucketKey === "requested-reviews" ? "none" : "started";

const reviewActions: Record<
  ReviewflowReviewProgress,
  "reviewChanges" | "startReview" | null
> = {
  decided: "reviewChanges",
  // nothing left to start, and no decision to compare the changes with
  started: null,
  none: "startReview",
};

/**
 * What a row offers, as the webapp's lists do; only `Start review` with a
 * reviewflow that does not say what the viewer may do. A live event replaces a
 * row before the board moves it, so the bucket is trusted only then. An
 * auto-merge has no button on the row: the dialog of the merge offers it while
 * checks block one.
 */
export const selectBoardRowActions = (
  { viewerState }: Pick<ReviewflowBoardPr, "viewerState">,
  bucketKey: string,
): BoardRowActions => {
  if (reviewRequestBucketKeys.includes(bucketKey)) {
    return {
      main: reviewActions[
        viewerState?.reviewProgress ?? progressOfBucket(bucketKey)
      ],
      canDecline: viewerState?.canDeclineReview ?? false,
    };
  }
  const main = ((): BoardConfirmedAction | null => {
    if (viewerState?.canRequestReviewAgain) return "requestReview";
    return viewerState?.canMerge ? "merge" : null;
  })();
  return { main, canDecline: false };
};
