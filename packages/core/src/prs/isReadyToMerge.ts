import type { LabelEmbed, ReviewflowPr } from "../mongo.ts";

interface IsReadyToMergeOptions {
  pr: Pick<
    ReviewflowPr,
    "autoMergeRequestedBy" | "isClosed" | "isDraft" | "labels" | "reviews"
  >;
  isAutomergeLabel: (label: LabelEmbed) => boolean;
}

/**
 * The "ready-to-merge" bucket (`prBucketCriteria.ts`), less the pull requests
 * an auto-merge is already requested for: merging is all that is left to ask
 * of their owners. As in the bucket, a missing group of reviews is unknown.
 */
export const isReadyToMerge = ({
  pr: { autoMergeRequestedBy, isClosed, isDraft, labels, reviews },
  isAutomergeLabel,
}: IsReadyToMergeOptions): boolean =>
  !isClosed &&
  !isDraft &&
  !autoMergeRequestedBy &&
  !labels?.some(isAutomergeLabel) &&
  reviews?.approved?.length > 0 &&
  reviews.reviewRequested?.length === 0 &&
  reviews.teamReviewRequested?.length === 0 &&
  reviews.changesRequested?.length === 0;
