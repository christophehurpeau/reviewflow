import { readCommit } from "./checkoutBranchDiff.ts";
import { git } from "./run.ts";
import { readPullRequestHeads } from "./worktreeRemoval.ts";

export interface CountUnsavedCommitsParams {
  cwd: string;
  sha: string;
  pullRequestHeads: { number: number; sha: string }[];
}

/**
 * Commits of `sha` in no remote-tracking branch and in no pull request head,
 * which GitHub keeps after the branch is deleted. Throws when git cannot
 * count: an unread branch is never taken for a saved one.
 */
export const countUnsavedCommits = async ({
  cwd,
  sha,
  pullRequestHeads,
}: CountUnsavedCommitsParams): Promise<number> => {
  const heads = await readPullRequestHeads(cwd, pullRequestHeads);
  const count = await git(cwd, [
    "rev-list",
    "--count",
    sha,
    "--not",
    "--remotes",
    ...heads,
  ]);
  return Number(count.trim());
};

export interface BranchAtCommit {
  cwd: string;
  name: string;
  sha: string;
}

/**
 * `git branch -D`: `-d` refuses a squash-merged branch, whose commits are not
 * the base's. The caller has proven them saved (`countUnsavedCommits`) for
 * `sha`, so a branch that moved since is refused; git still refuses one that a
 * worktree has out.
 */
export const deleteBranchAt = async ({
  cwd,
  name,
  sha,
}: BranchAtCommit): Promise<void> => {
  if ((await readCommit(cwd, `refs/heads/${name}`)) !== sha) {
    throw new Error(`${name} moved since it was listed`);
  }
  await git(cwd, ["branch", "--quiet", "-D", "--", name]);
};

/** git refuses a name that exists again. The upstream it tracked is not set back. */
export const restoreBranchAt = async ({
  cwd,
  name,
  sha,
}: BranchAtCommit): Promise<void> => {
  await git(cwd, ["branch", "--quiet", "--no-track", "--", name, sha]);
};
