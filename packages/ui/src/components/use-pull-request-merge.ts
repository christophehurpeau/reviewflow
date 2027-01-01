import type { PullRequestRef } from "@reviewflow/sdk";
import { useState } from "react";
import type { MergeActions, PullRequestToMerge } from "./merge-details.tsx";
import { mergeStep } from "./merge-step.ts";
import type { PullRequestTarget } from "./use-confirm-edit.ts";
import type { UsePullRequestToConfirmOptions } from "./use-pull-request-to-confirm.ts";
import { usePullRequestToConfirm } from "./use-pull-request-to-confirm.ts";

interface UsePullRequestMergeOptions extends UsePullRequestToConfirmOptions {
  /** the head the merge was asked for; null or absent: the first one read */
  shownHeadSha?: string | null;
}

interface PullRequestMerge extends Omit<MergeActions, "onOpenPullRequest"> {
  target: PullRequestTarget<PullRequestToMerge>;
}

/**
 * Only one head is merged, whatever is pushed since: mount it anew to start
 * again.
 */
export const usePullRequestMerge = (
  ref: PullRequestRef,
  { shownHeadSha: askedHeadSha = null, ...options }: UsePullRequestMergeOptions,
): PullRequestMerge => {
  const { dataSource } = options;
  const { detail, detailError, onConfirm } = usePullRequestToConfirm(
    ref,
    options,
  );
  const reviewflow = dataSource.useReviewflowPr(ref);
  const pullRequest = detail?.pullRequest ?? null;
  const [shownHeadSha, setShownHeadSha] = useState(askedHeadSha);
  if (shownHeadSha === null && pullRequest !== null) {
    setShownHeadSha(pullRequest.headSha);
  }

  const target = ((): PullRequestTarget<PullRequestToMerge> => {
    if (
      pullRequest === null ||
      // without it, the commit message reviewflow expects is not known
      reviewflow.value === null ||
      shownHeadSha === null
    ) {
      const error = detailError ?? reviewflow.error;
      return error === null
        ? { status: "loading" }
        : { status: "failed", error };
    }
    // a later read failing keeps what is shown, and what GitHub refused on it
    const step = mergeStep({
      pullRequest,
      reviewflowPr: reviewflow.value.pr,
      shownHeadSha,
    });
    return {
      status: "loaded",
      pr: {
        ...pullRequest,
        step:
          step.kind === "computing" && detailError !== null
            ? { ...step, reason: detailError }
            : step,
      },
    };
  })();

  return {
    target,
    onConfirm,
    onReadAgain: () => dataSource.reload(ref, ["detail"]),
  };
};
