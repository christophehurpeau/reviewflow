import type { PullRequestRef } from "../api/pullRequest.ts";
import { diffPaths } from "../diff/diffPaths.ts";
import { groupDiffPaths, noPackages } from "../diff/groupDiffPaths.ts";
import type { IsPackage } from "../diff/groupDiffPaths.ts";
import type { PullRequestDiffResponse } from "../diff/types.ts";
import { isSha } from "../utils/isSha.ts";
import { fetchCompareDiff } from "./fetchCompareDiff.ts";
import type { GitHubTransport } from "./transport.ts";

export interface GitHubDiffRequest {
  transport: GitHubTransport;
  ref: PullRequestRef;
  head: string;
  base: string;
  /** where the manifests are at `head`; absent: files are grouped by first directory */
  isPackage?: IsPackage;
}

/**
 * A pull request's diff from GitHub alone, for a caller with no checkout to
 * read it from: `fallbackReason` is null, since nothing else was tried.
 */
export const readGitHubDiff = async ({
  transport,
  ref,
  head,
  base,
  isPackage = noPackages,
}: GitHubDiffRequest): Promise<PullRequestDiffResponse> => {
  if (!isSha(head) || !isSha(base)) {
    throw new Error("head and base must be commit shas");
  }
  const patch = await fetchCompareDiff(transport, {
    ownerRepo: ref.ownerRepo,
    base,
    head,
  });
  return {
    source: "github",
    fallbackReason: null,
    whitespace: "show",
    patch,
    sides: null,
    omitted: [],
    groups: groupDiffPaths(isPackage, diffPaths(patch)),
  };
};
