import type {
  PullRequestAutoMerge,
  PullRequestDetail,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";

/** How an auto-merge is asked for, and so how it is cancelled. */
export type AutoMergeVia =
  | { kind: "github" }
  | { kind: "reviewflow"; label: string };

/**
 * What the merge box offers about auto-merge:
 * - `enabled`: GitHub's auto-merge is set; `cancelVia` null when the viewer
 *   may not cancel it;
 * - `requested`: reviewflow's label is on the pull request and GitHub's
 *   auto-merge is not set yet: reviewflow is about to merge or set it;
 * - `available`: the merge is blocked and auto-merge can be asked for;
 * - `unavailable`: it could be, once `reason` is gone;
 * - `none`: nothing to offer, the merge button says it all.
 */
export type AutoMergeOffer =
  | {
      kind: "enabled";
      autoMerge: PullRequestAutoMerge;
      cancelVia: AutoMergeVia | null;
    }
  | { kind: "requested"; label: string }
  | { kind: "available"; via: AutoMergeVia }
  | { kind: "unavailable"; reason: string }
  | { kind: "none" };

export interface AutoMergeOfferParams {
  pullRequest: Pick<
    PullRequestDetail,
    | "autoMerge"
    | "labels"
    | "mergeMethods"
    | "mergeState"
    | "viewerCanDisableAutoMerge"
    | "viewerCanEnableAutoMerge"
  >;
  /** why the merge is refused right now; null: it can be merged */
  blockReason: string | null;
  /** null: no reviewflow, no copy, or still reading (see `reviewflowReading`) */
  reviewflowPr: Pick<ReviewflowPrDetail, "automergeLabel"> | null;
  reviewflowReading: boolean;
}

/** Auto-merge waits on reviews and checks; a conflict or a draft it cannot. */
const waitsForAutoMerge = (
  mergeState: PullRequestDetail["mergeState"],
): boolean =>
  mergeState === "blocked" ||
  mergeState === "behind" ||
  mergeState === "unstable" ||
  mergeState === "hasHooks";

/**
 * reviewflow first: its label has the bot write the commit message, check the
 * restricted approvals and say on the pull request why it could not. GitHub's
 * own auto-merge otherwise. GitHub's answer on the viewer's rights gates
 * both: the bot sets that same auto-merge.
 */
export const autoMergeOffer = ({
  pullRequest,
  blockReason,
  reviewflowPr,
  reviewflowReading,
}: AutoMergeOfferParams): AutoMergeOffer => {
  const label = reviewflowPr?.automergeLabel ?? null;
  const labelled =
    label !== null && pullRequest.labels.some(({ name }) => name === label);

  if (pullRequest.autoMerge !== null) {
    const cancelVia = ((): AutoMergeVia | null => {
      if (labelled) return { kind: "reviewflow", label };
      if (pullRequest.viewerCanDisableAutoMerge) return { kind: "github" };
      return null;
    })();
    return { kind: "enabled", autoMerge: pullRequest.autoMerge, cancelVia };
  }
  if (labelled) return { kind: "requested", label };
  if (
    blockReason === null ||
    pullRequest.mergeMethods.length === 0 ||
    !waitsForAutoMerge(pullRequest.mergeState) ||
    !pullRequest.viewerCanEnableAutoMerge
  ) {
    return { kind: "none" };
  }
  if (reviewflowReading) {
    return { kind: "unavailable", reason: "Reading reviewflow…" };
  }
  return {
    kind: "available",
    via: label === null ? { kind: "github" } : { kind: "reviewflow", label },
  };
};
