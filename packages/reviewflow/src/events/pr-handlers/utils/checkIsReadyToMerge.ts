import type { ReviewflowPr } from "@reviewflow/core";
import type { LabelResponse } from "../../../context/initRepoLabels.ts";
import type { PullRequestFromRestEndpoint } from "./fetchPr.ts";

interface CheckIsReadyToMergeOptions {
  pullRequest: Pick<PullRequestFromRestEndpoint, "draft" | "state"> & {
    auto_merge: object | null;
  };
  reviewflowPr: Pick<
    ReviewflowPr,
    "autoMergeRequestedBy" | "labels" | "reviews"
  >;
  automergeLabel: Pick<LabelResponse, "id"> | undefined;
}

/**
 * The "ready-to-merge" bucket (`prBucketCriteria.ts` in core), less the pull
 * requests an auto-merge is already requested for.
 */
export const checkIsReadyToMerge = ({
  pullRequest,
  reviewflowPr: { autoMergeRequestedBy, labels = [], reviews },
  automergeLabel,
}: CheckIsReadyToMergeOptions): boolean =>
  pullRequest.state === "open" &&
  !pullRequest.draft &&
  !pullRequest.auto_merge &&
  !autoMergeRequestedBy &&
  !labels.some(({ id }) => id === automergeLabel?.id) &&
  reviews.approved.length > 0 &&
  reviews.reviewRequested.length === 0 &&
  reviews.teamReviewRequested.length === 0 &&
  reviews.changesRequested.length === 0;
