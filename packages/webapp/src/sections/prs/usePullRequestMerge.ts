import type { PullRequestAddress } from "@reviewflow/modules";
import { mergeStep } from "@reviewflow/ui";
import { useState } from "react";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { MergeActions, PullRequestToMerge } from "./MergeDetails.tsx";
import type { UsePullRequestToConfirmOptions } from "./usePullRequestToConfirm.ts";
import { usePullRequestToConfirm } from "./usePullRequestToConfirm.ts";

interface UsePullRequestMergeOptions extends UsePullRequestToConfirmOptions {
  /** the head the merge was asked for; null or absent: the first one read */
  shownHeadSha?: string | null;
}

interface PullRequestMerge extends Omit<MergeActions, "onOpenPullRequest"> {
  target: LinkedPullRequestTarget<PullRequestToMerge>;
}

/**
 * Only one head is merged, whatever is pushed since: mount it anew to start
 * again.
 */
export const usePullRequestMerge = (
  pr: PullRequestAddress,
  { shownHeadSha: askedHeadSha = null, ...options }: UsePullRequestMergeOptions,
): PullRequestMerge => {
  const { dataSource, ref, detail, detailError, onConfirm } =
    usePullRequestToConfirm(pr, options);
  const reviewflow = dataSource.useReviewflowPr(ref);
  const pullRequest = detail?.pullRequest ?? null;
  const [shownHeadSha, setShownHeadSha] = useState(askedHeadSha);
  if (shownHeadSha === null && pullRequest !== null) {
    setShownHeadSha(pullRequest.headSha);
  }

  const target = ((): LinkedPullRequestTarget<PullRequestToMerge> => {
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
