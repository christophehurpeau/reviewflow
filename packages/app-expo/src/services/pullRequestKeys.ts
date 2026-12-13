import type { PullRequestPart, PullRequestRef } from "@reviewflow/sdk";

export const pullRequestKey = ({ ownerRepo, number }: PullRequestRef) =>
  ["pullRequest", ownerRepo, number] as const;

/** Every part read from GitHub: what `reload` reads again. */
export const partsKey = (ref: PullRequestRef) =>
  [...pullRequestKey(ref), "part"] as const;

/** reviewflow's copy, read again when a part it stands in for changes */
export const reviewflowPrKey = (ref: PullRequestRef) =>
  [...pullRequestKey(ref), "reviewflow"] as const;

/**
 * The parts reviewflow's copy stands in for: the detail, whose review state
 * and state head the screen with its status badge, and the checks.
 */
export const reviewflowCopyParts: readonly PullRequestPart[] = [
  "detail",
  "checks",
];
