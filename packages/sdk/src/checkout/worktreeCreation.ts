import type { CheckoutBranchesResponse, OpenPullRequest } from "./overview.ts";
import { pullRequestOfBranch } from "./overview.ts";

/** `POST /api/repos/worktree-create?repo=<owner/repo>` — a local branch, or a pull request that has none here. */
export type WorktreeCreationRequest =
  | { branch: string }
  | { pullRequest: number };

export interface WorktreeCreationResult {
  /** as `git worktree list` names it */
  path: string;
  /** null for a fork's pull request, checked out on a detached HEAD */
  branch: string | null;
  /** the worktree is there, but the repository's `post-checkout` hook failed: what it printed */
  setupError: string | null;
  /** a fork's pull request: the hooks, which install or run what is checked out, did not run */
  hooksSkipped: boolean;
}

export const worktreesFolder = ".claude/worktrees";

/** One folder per branch, `/` replaced as Claude Code does. */
export const branchWorktreeFolder = (branch: string): string =>
  `${worktreesFolder}/${branch.replaceAll("/", "+")}`;

export const pullRequestWorktreeFolder = (number: number): string =>
  `${worktreesFolder}/pr-${String(number)}`;

/** The pull request a worktree was created for without a branch (`pullRequestWorktreeFolder`). */
export const pullRequestOfWorktreePath = (
  nativePath: string,
): number | null => {
  const path = nativePath.replaceAll("\\", "/");
  const number = Number(/\/pr-(\d+)$/.exec(path)?.[1] ?? "");
  return number > 0 && path.endsWith(`/${pullRequestWorktreeFolder(number)}`)
    ? number
    : null;
};

/** What to ask for to work on this pull request; null when a worktree already has it out. */
export const worktreeCreationOf = (
  ownerRepo: string,
  pullRequest: OpenPullRequest,
  { branches, worktrees }: CheckoutBranchesResponse,
): WorktreeCreationRequest | null => {
  const openable = worktrees.filter(({ prunable }) => !prunable);
  const branch = branches.find(
    ({ name }) => pullRequestOfBranch([pullRequest], ownerRepo, name) !== null,
  );
  if (branch !== undefined) {
    return openable.some((worktree) => worktree.branch === branch.name)
      ? null
      : { branch: branch.name };
  }
  return openable.some(
    ({ path }) => pullRequestOfWorktreePath(path) === pullRequest.number,
  )
    ? null
    : { pullRequest: pullRequest.number };
};
