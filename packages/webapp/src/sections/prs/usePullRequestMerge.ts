import type { PullRequestAddress } from "@reviewflow/modules";
import { mergeStep } from "@reviewflow/ui";
import { useState } from "react";
import type { LinkedPullRequestTarget } from "./LinkedPullRequestScreen.tsx";
import type { MergeActions, PullRequestToMerge } from "./MergeDetails.tsx";
import { useLinkedPullRequestDataSource } from "./useLinkedPullRequestDataSource.ts";

interface UsePullRequestMergeOptions {
  /** merged, or its auto-merge enabled */
  onDone: () => void;
  /** the head the merge was asked for; null or absent: the first one read */
  shownHeadSha?: string | null;
  /** false: nothing is read any more, what was read stays */
  isReading?: boolean;
}

interface PullRequestMerge extends Omit<MergeActions, "onOpenPullRequest"> {
  target: LinkedPullRequestTarget<PullRequestToMerge>;
}

/**
 * Reads and merges through the pull request page's data source: on GitHub, as
 * the signed-in user. Only one head is merged, whatever is pushed since:
 * mount it anew to start again. Holds only under the `queryClient`'s provider.
 */
export const usePullRequestMerge = (
  pr: PullRequestAddress,
  {
    onDone,
    shownHeadSha: askedHeadSha = null,
    isReading,
  }: UsePullRequestMergeOptions,
): PullRequestMerge => {
  const dataSource = useLinkedPullRequestDataSource({ isReading });
  const ref = {
    ownerRepo: `${pr.orgLogin}/${pr.repoName}`,
    number: pr.number,
  };
  const detail = dataSource.usePart(ref, "detail");
  const reviewflow = dataSource.useReviewflowPr(ref);
  // reviewflow's copy, shown by the page until GitHub answers, decides nothing
  const pullRequest = detail.cached
    ? null
    : (detail.value?.pullRequest ?? null);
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
      const error = detail.error ?? reviewflow.error;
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
          step.kind === "computing" && detail.error !== null
            ? { ...step, reason: detail.error }
            : step,
      },
    };
  })();

  return {
    target,
    onConfirm: async (edit) => {
      try {
        await dataSource.edit(ref, edit);
      } catch (error) {
        // a refusal usually means the state moved: what is shown follows
        await dataSource.reload(ref, ["detail"]);
        throw error;
      }
      onDone();
      // for the pull request's page, which may hold these parts already
      await dataSource.reload(ref);
    },
    onReadAgain: () => dataSource.reload(ref, ["detail"]),
  };
};
