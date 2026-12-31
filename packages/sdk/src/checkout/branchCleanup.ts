import type { BranchDiffBase } from "../diff/types.ts";
import type { BranchPullRequest, CheckoutBranch } from "./overview.ts";
import type { LocalOnlyIgnored } from "./worktreeRemoval.ts";

const wasPushed = (branch: CheckoutBranch, base: BranchDiffBase): boolean =>
  branch.upstream !== null && branch.upstream !== `origin/${base.name}`;

/**
 * Whether the branch's work is over: in the base, its remote branch deleted, or
 * its pull request settled. A branch just created from the base has no commit
 * of its own and reads as merged too: it is kept at the base's commit, and, when
 * it was never pushed, as long as a worktree has it out, which may be about to
 * commit on it.
 */
export const isSpentBranch = (
  branch: CheckoutBranch,
  base: BranchDiffBase | null,
  hasSettledPullRequest: boolean,
): boolean => {
  if (branch.name === base?.name || branch.sha === base?.sha) return false;
  if (hasSettledPullRequest || branch.upstreamGone) return true;
  return (
    base !== null &&
    branch.merged &&
    (branch.worktreePath === null || wasPushed(branch, base))
  );
};

export interface BranchCleanupWorktree {
  path: string;
  /** why it cannot be removed; empty when it can */
  refusals: string[];
  /** deleted with it, with no copy in the main checkout */
  localOnlyIgnored: LocalOnlyIgnored[];
}

export interface BranchCleanupCandidate {
  name: string;
  /** the commit a deletion is asked for: a branch that moved since is kept */
  sha: string;
  merged: boolean;
  /** the settled pull request of the branch; null when none is known */
  pullRequest: Pick<BranchPullRequest, "number" | "state" | "title"> | null;
  /** commits in no remote branch and in no pull request: deleting would lose them */
  unsavedCommits: number;
  /** the worktree it is checked out in, removed with it; null when none */
  worktree: BranchCleanupWorktree | null;
}

/** `GET /api/repos/branch-cleanup?repo=<owner/repo>` — the spent local branches, most recently committed first. */
export interface BranchCleanupResponse {
  candidates: BranchCleanupCandidate[];
  /** why GitHub could not be read: its pull requests then prove nothing, and more branches are kept */
  pullRequestsError: string | null;
}

/** `POST /api/repos/branch-cleanup?repo=<owner/repo>` — every refusal is read again before each deletion. */
export interface BranchCleanupRequest {
  branches: Pick<BranchCleanupCandidate, "name" | "sha">[];
}

export interface BranchCleanupResult {
  name: string;
  sha: string;
  /** the worktree removed, even when the branch was then kept; null when none was */
  removedWorktree: string | null;
  /** why the branch is still there; null once deleted */
  error: string | null;
}

export interface BranchCleanupResultsResponse {
  results: BranchCleanupResult[];
}

/** `POST /api/repos/branch-restore?repo=<owner/repo>` — only a branch this server deleted, at its commit. */
export interface BranchRestoreRequest {
  names: string[];
}

export const branchCleanupRefusals = ({
  unsavedCommits,
  worktree,
}: BranchCleanupCandidate): string[] => [
  ...(unsavedCommits === 0
    ? []
    : [
        `${unsavedCommits === 1 ? "1 commit is" : `${String(unsavedCommits)} commits are`} in no remote branch and in no pull request.`,
      ]),
  ...(worktree?.refusals ?? []),
];

/** Deletable and demonstrably merged, with no ignored file of its own to lose: offered checked. */
export const isBranchCleanupSuggested = (
  candidate: BranchCleanupCandidate,
): boolean =>
  branchCleanupRefusals(candidate).length === 0 &&
  (candidate.merged || candidate.pullRequest?.state === "MERGED") &&
  (candidate.worktree?.localOnlyIgnored ?? []).every(
    ({ kind }) => kind === "regenerable",
  );
