import type { PullRequestPart, PullRequestRef } from "@reviewflow/sdk";
import type { QueryClient } from "@tanstack/react-query";
import {
  isAnnouncedByReviewflow,
  partQuery,
  partStaleTimeFor,
  repositoryAttachmentQuery,
  reviewflowPrQuery,
} from "./pullRequestDataSource.tsx";

/**
 * What the screen reads from GitHub as it opens, on the Review tab a reviewer
 * lands on. The checks come with reviewflow's copy when it has them; the diff
 * is left to the screen.
 */
const openingParts: PullRequestPart[] = [
  "detail",
  "timeline",
  "files",
  "commits",
];

/** a read that fails is the screen's to show when it opens */
const ignoreFailure = (): void => undefined;

/**
 * What the screen reads without GitHub: reviewflow's copy (the header, the
 * checks) and whether the repository has a checkout. Never fails.
 */
export const prefetchWithoutGitHub = async (
  client: QueryClient,
  ref: PullRequestRef,
): Promise<void> => {
  await Promise.all([
    client.query(reviewflowPrQuery(ref)).catch(ignoreFailure),
    client.query(repositoryAttachmentQuery(ref)).catch(ignoreFailure),
  ]);
};

/**
 * What the screen reads as it opens, for a pull request about to be shown:
 * GitHub is asked no sooner than the screen would ask it anyway. The
 * candidates are left to the conversation tab, the only one that reads them.
 */
export const prefetchPullRequest = async (
  client: QueryClient,
  ref: PullRequestRef,
): Promise<void> => {
  const staleTime = partStaleTimeFor(isAnnouncedByReviewflow(client, ref));
  await Promise.all([
    ...openingParts.map((part) =>
      client.query({ ...partQuery(ref, part), staleTime }).catch(ignoreFailure),
    ),
    prefetchWithoutGitHub(client, ref),
  ]);
};
