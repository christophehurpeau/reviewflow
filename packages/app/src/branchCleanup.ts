import type {
  BranchCleanupCandidate,
  BranchCleanupResponse,
  BranchCleanupResult,
  BranchCleanupWorktree,
  BranchPullRequest,
  BranchPullRequestCandidate,
  CheckoutBranch,
  CheckoutBranchesResponse,
  CheckoutWorktree,
  SettledBranchPullRequestsResponse,
} from "@reviewflow/sdk";
import {
  branchCleanupRefusals,
  isSpentBranch,
  worktreeRemovalRefusals,
} from "@reviewflow/sdk";
import type { RouteDeps } from "./routes.ts";
import { settledCandidateOf } from "./settledPullRequests.ts";

type CleanupDeps = Pick<RouteDeps, "operations" | "reviewflow" | "transport">;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

interface ReadSettledPullRequestsParams {
  deps: Pick<RouteDeps, "operations" | "reviewflow">;
  ownerRepo: string;
  checkout: string;
  overview: CheckoutBranchesResponse;
}

/**
 * reviewflow's newest pull request of every local branch, one lookup for all,
 * kept when merged or closed and proven the branch's: a reused name's older
 * one is left out. No GitHub fallback: without a token, nothing is asked.
 */
export const readSettledPullRequests = async ({
  deps,
  ownerRepo,
  checkout,
  overview: { base, branches },
}: ReadSettledPullRequestsParams): Promise<SettledBranchPullRequestsResponse> => {
  const results = await deps.reviewflow.lookup(
    branches.map(({ name }) => ({ ownerRepo, headRef: name })),
  );
  if (results === null) return { connected: false, branches: [] };
  const settled = await Promise.all(
    branches.map(async ({ name, sha }, index) => {
      const result = results[index];
      const candidate =
        result === undefined ? null : settledCandidateOf(result);
      if (candidate === null) return [];
      const linked = await deps.operations.linkBranchPullRequests({
        checkout,
        branch: name,
        pullRequests: [candidate],
        tip: sha,
        defaultBranch: base?.name,
      });
      return linked.map((pullRequest) => ({ branch: name, pullRequest }));
    }),
  );
  return { connected: true, branches: settled.flat() };
};

interface CleanupTarget {
  candidate: BranchCleanupCandidate;
  pullRequestHeads: { number: number; sha: string }[];
}

interface CleanupTargets {
  targets: CleanupTarget[];
  pullRequestsError: string | null;
}

interface CleanupRequest {
  deps: CleanupDeps;
  ownerRepo: string;
  checkout: string;
}

interface ReadWorktreeParams {
  deps: CleanupDeps;
  worktree: CheckoutWorktree;
  pullRequestHeads: CleanupTarget["pullRequestHeads"];
}

const readWorktree = async ({
  deps,
  worktree: { path, main },
  pullRequestHeads,
}: ReadWorktreeParams): Promise<BranchCleanupWorktree> => {
  if (main) {
    return {
      path,
      refusals: [
        "It is checked out in the main checkout: switch to another branch first.",
      ],
      localOnlyIgnored: [],
    };
  }
  const status = await deps.operations.readWorktreeRemovalStatus({
    worktree: path,
    pullRequestHeads,
  });
  return {
    path,
    // the branch's own unsaved commits are the candidate's
    refusals: worktreeRemovalRefusals({ ...status, unpushedCommits: 0 }),
    localOnlyIgnored: status.localOnlyIgnored,
  };
};

const readTargets = async (
  { deps, ownerRepo, checkout }: CleanupRequest,
  isWanted: (branch: CheckoutBranch) => boolean,
): Promise<CleanupTargets> => {
  const { operations, transport } = deps;
  const overview = await operations.readBranches(checkout);
  const settled = await readSettledPullRequests({
    deps,
    ownerRepo,
    checkout,
    overview,
  }).catch(
    // GitHub is asked instead, as without a token
    (): SettledBranchPullRequestsResponse => ({
      connected: false,
      branches: [],
    }),
  );
  const settledOf = (branch: CheckoutBranch): BranchPullRequest | null =>
    settled.branches.find((entry) => entry.branch === branch.name)
      ?.pullRequest ?? null;
  let pullRequestsError: string | null = null;

  const readOwnPullRequests = async (
    branch: CheckoutBranch,
  ): Promise<{
    heads: BranchPullRequestCandidate[];
    own: BranchPullRequest | null;
  }> => {
    try {
      const heads = await operations.fetchBranchPullRequests(
        transport,
        ownerRepo,
        branch.name,
      );
      const linked = await operations.linkBranchPullRequests({
        checkout,
        branch: branch.name,
        pullRequests: heads,
        tip: branch.sha,
        defaultBranch: overview.base?.name,
      });
      return {
        heads,
        own: linked.find(({ state }) => state === "OPEN") ?? linked[0] ?? null,
      };
    } catch (error) {
      pullRequestsError = messageOf(error);
      return { heads: [], own: null };
    }
  };

  const readTarget = async (branch: CheckoutBranch): Promise<CleanupTarget> => {
    const known = settledOf(branch);
    const { heads, own } =
      known !== null || branch.merged
        ? { heads: known === null ? [] : [known], own: known }
        : await readOwnPullRequests(branch);
    const pullRequestHeads = heads.map(({ number, sha }) => ({ number, sha }));
    const worktree = overview.worktrees.find(
      ({ path, prunable }) => path === branch.worktreePath && !prunable,
    );
    return {
      pullRequestHeads,
      candidate: {
        name: branch.name,
        sha: branch.sha,
        merged: branch.merged,
        pullRequest:
          own === null
            ? null
            : { number: own.number, title: own.title, state: own.state },
        // every commit is in the base: counting costs seconds on a large repository
        unsavedCommits: branch.merged
          ? 0
          : await operations.countUnsavedCommits({
              cwd: checkout,
              sha: branch.sha,
              pullRequestHeads,
            }),
        worktree:
          worktree === undefined
            ? null
            : await readWorktree({ deps, worktree, pullRequestHeads }),
      },
    };
  };

  const targets = await Promise.all(
    overview.branches
      .filter(
        (branch) =>
          isWanted(branch) &&
          isSpentBranch(branch, overview.base, settledOf(branch) !== null),
      )
      .map(readTarget),
  );
  return {
    // an open one is live work, whatever became of the remote branch
    targets: targets.filter(
      ({ candidate }) => candidate.pullRequest?.state !== "OPEN",
    ),
    pullRequestsError,
  };
};

export const readBranchCleanup = async (
  request: CleanupRequest,
): Promise<BranchCleanupResponse> => {
  const { targets, pullRequestsError } = await readTargets(request, () => true);
  return {
    candidates: targets.map(({ candidate }) => candidate),
    pullRequestsError,
  };
};

/** By checkout and branch name: what a restore may bring back, for the life of the server. */
const deletedBranches = new Map<string, string>();

const deletedKey = (checkout: string, name: string): string =>
  `${checkout}\n${name}`;

interface BranchAtCommit {
  name: string;
  sha: string;
}

const cleanUpBranch = async (
  { deps: { operations }, checkout }: CleanupRequest,
  { name, sha }: BranchAtCommit,
  target: CleanupTarget | undefined,
): Promise<BranchCleanupResult> => {
  let removedWorktree: string | null = null;
  try {
    if (target === undefined || target.candidate.sha !== sha) {
      throw new Error("It changed since it was listed.");
    }
    const { candidate, pullRequestHeads } = target;
    const refusals = branchCleanupRefusals(candidate);
    if (refusals.length > 0) throw new Error(refusals.join(" "));
    if (candidate.worktree !== null) {
      const plan = await operations.prepareWorktreeRemoval({
        worktree: candidate.worktree.path,
        pullRequestHeads,
        deleteBranch: false,
      });
      await operations.completeWorktreeRemoval(plan);
      removedWorktree = candidate.worktree.path;
    }
    await operations.deleteBranchAt({ cwd: checkout, name, sha });
    deletedBranches.set(deletedKey(checkout, name), sha);
    return { name, sha, removedWorktree, error: null };
  } catch (error) {
    return { name, sha, removedWorktree, error: messageOf(error) };
  }
};

/** One after the other: git locks the repository's refs, and a failure leaves the next ones to run. */
export const cleanUpBranches = async (
  request: CleanupRequest,
  branches: BranchAtCommit[],
): Promise<BranchCleanupResult[]> => {
  const names = new Set(branches.map(({ name }) => name));
  const { targets } = await readTargets(request, ({ name }) => names.has(name));
  const results: BranchCleanupResult[] = [];
  for (const branch of branches) {
    results.push(
      await cleanUpBranch(
        request,
        branch,
        targets.find(({ candidate }) => candidate.name === branch.name),
      ),
    );
  }
  return results;
};

/** Only what this server deleted: the request names a branch, never a commit. */
export const restoreBranches = async (
  { operations }: Pick<RouteDeps, "operations">,
  checkout: string,
  names: string[],
): Promise<void> => {
  for (const name of names) {
    const sha = deletedBranches.get(deletedKey(checkout, name));
    if (sha === undefined) {
      throw new Error(`${name} was not deleted from here`);
    }
    await operations.restoreBranchAt({ cwd: checkout, name, sha });
    deletedBranches.delete(deletedKey(checkout, name));
  }
};
