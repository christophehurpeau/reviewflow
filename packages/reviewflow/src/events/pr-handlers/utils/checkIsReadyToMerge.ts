import type { ReviewflowPr } from "@reviewflow/core";
import { isReadyToMerge } from "@reviewflow/core";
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

/** `isReadyToMerge`, on the state GitHub just answered rather than the stored one. */
export const checkIsReadyToMerge = ({
  pullRequest,
  reviewflowPr: { autoMergeRequestedBy, labels, reviews },
  automergeLabel,
}: CheckIsReadyToMergeOptions): boolean =>
  !pullRequest.auto_merge &&
  isReadyToMerge({
    pr: {
      autoMergeRequestedBy,
      labels,
      reviews,
      isClosed: pullRequest.state !== "open",
      isDraft: pullRequest.draft ?? false,
    },
    isAutomergeLabel: ({ id }) => id === automergeLabel?.id,
  });
