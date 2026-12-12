import type { PullRequestPart, PullRequestRef } from "@reviewflow/sdk";
import type { QueryClient } from "@tanstack/react-query";
import {
  candidatesQuery,
  partQuery,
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

/** Never fails: a read that fails is the screen's to show when it opens. */
export const prefetchPullRequest = async (
  client: QueryClient,
  ref: PullRequestRef,
): Promise<void> => {
  await Promise.all([
    ...openingParts.map((part) => client.prefetchQuery(partQuery(ref, part))),
    client.prefetchQuery(candidatesQuery(ref)),
    client.prefetchQuery(reviewflowPrQuery(ref)),
    client.prefetchQuery(repositoryAttachmentQuery(ref)),
  ]);
};
