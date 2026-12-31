import type {
  BranchCleanupRequest,
  BranchCleanupResponse,
  BranchCleanupResult,
  BranchCleanupResultsResponse,
  BranchDiffScope,
  BranchPullRequestsResponse,
  CheckoutBranchDiffResponse,
  CheckoutBranchesResponse,
  CheckoutCommitsResponse,
  CheckoutRepo,
  CheckoutReposResponse,
  CheckoutSyncResponse,
  CheckoutWorktreeStatusesResponse,
  CloneRepositoryRequest,
  CloneRepositoryResponse,
  CommitDiffResponse,
  CommitFilesRequest,
  CommitFilesResponse,
  DiffWhitespace,
  OpenPullRequestsResponse,
  RepoPathSuggestionsResponse,
  SettledBranchPullRequestsResponse,
  WorktreeCreationRequest,
  WorktreeCreationResult,
  WorktreeRemovalRequest,
  WorktreeRemovalResult,
  WorktreeRemovalStatusResponse,
} from "@reviewflow/sdk";
import type { RepoListItem, WorktreeRemovalCheck } from "@reviewflow/ui";
import type { QueryClient, UseQueryResult } from "@tanstack/react-query";
import {
  keepPreviousData,
  queryOptions,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { getJson, postJson } from "./api.ts";
import { repoAttachmentKey } from "./configApi.ts";

export const reposQueryKey = ["repos"] as const;

/** Every configured checkout and the branch it has out, read again on each visit. */
export const useRepos = (): UseQueryResult<CheckoutReposResponse> =>
  useQuery({
    queryKey: reposQueryKey,
    queryFn: () => getJson<CheckoutReposResponse>("/api/repos"),
    refetchOnMount: "always",
  });

/** A listed checkout, or one of its worktrees: what every checkout read names. */
export interface CheckoutRef {
  ownerRepo: string;
  /** a path `git worktree list` gave; null: the listed checkout itself */
  worktree: string | null;
  /**
   * A local branch read in place of the checkout's HEAD, by the diff and the
   * commits only: it has no working tree, status or sync of its own.
   */
  branch?: string;
}

const checkoutQuery = ({
  ownerRepo,
  worktree,
  branch,
}: CheckoutRef): Record<string, string> => ({
  repo: ownerRepo,
  ...(worktree === null ? {} : { worktree }),
  ...(branch === undefined ? {} : { branch }),
});

interface UseRepoDiffParams {
  checkout: CheckoutRef;
  scope: BranchDiffScope;
  whitespace: DiffWhitespace;
  /** false while another tab is shown: nothing is read for it */
  enabled: boolean;
}

/**
 * The checked-out branch against its base, or the working tree against HEAD.
 * Keyed by what decides the patch; the previous answer stays while the next is
 * read, so a whitespace toggle does not blank a long diff.
 */
export const useRepoDiff = ({
  checkout,
  scope,
  whitespace,
  enabled,
}: UseRepoDiffParams): UseQueryResult<CheckoutBranchDiffResponse> =>
  useQuery({
    queryKey: [
      "repoDiff",
      checkout.ownerRepo,
      checkout.worktree,
      checkout.branch ?? null,
      scope,
      whitespace,
    ],
    queryFn: ({ signal }) =>
      getJson<CheckoutBranchDiffResponse>(
        "/api/repos/diff",
        { ...checkoutQuery(checkout), scope, whitespace },
        signal,
      ),
    placeholderData: keepPreviousData,
    enabled,
  });

/**
 * The last commits of HEAD, newest first: read with the screen, since the
 * branch's commit count and its base head every tab.
 */
export const useRepoCommits = (
  checkout: CheckoutRef,
): UseQueryResult<CheckoutCommitsResponse> =>
  useQuery({
    queryKey: [
      "repoCommits",
      checkout.ownerRepo,
      checkout.worktree,
      checkout.branch ?? null,
    ],
    queryFn: ({ signal }) =>
      getJson<CheckoutCommitsResponse>(
        "/api/repos/commits",
        checkoutQuery(checkout),
        signal,
      ),
  });

interface UseCommitDiffParams {
  checkout: CheckoutRef;
  /** null: no commit is open, nothing is read */
  sha: string | null;
  whitespace: DiffWhitespace;
}

/** One commit against its first parent; a commit never changes, so its answer stays. */
export const useCommitDiff = ({
  checkout,
  sha,
  whitespace,
}: UseCommitDiffParams): UseQueryResult<CommitDiffResponse> =>
  useQuery({
    queryKey: ["repoCommit", checkout.ownerRepo, sha, whitespace],
    queryFn: ({ signal }) =>
      getJson<CommitDiffResponse>(
        "/api/repos/commit",
        { ...checkoutQuery(checkout), sha: sha ?? "", whitespace },
        signal,
      ),
    enabled: sha !== null,
    staleTime: Infinity,
  });

/**
 * The checkout's status. `fetched`: fetched first so Pull counts what the
 * remote has now, one network call when the screen opens and on each reload.
 * `local`: as of the last fetch, answered at once.
 */
const repoStatusOptions = (
  checkout: CheckoutRef,
  source: "fetched" | "local",
) =>
  queryOptions({
    queryKey: ["repoStatus", checkout.ownerRepo, checkout.worktree, source],
    queryFn: ({ signal }) =>
      getJson<CheckoutSyncResponse>(
        "/api/repos/status",
        source === "fetched"
          ? { ...checkoutQuery(checkout), fetch: "1" }
          : checkoutQuery(checkout),
        signal,
      ),
  });

export const useRepoStatus = (
  checkout: CheckoutRef,
  source: "fetched" | "local",
): UseQueryResult<CheckoutSyncResponse> =>
  useQuery(repoStatusOptions(checkout, source));

/** Each listed checkout with its status as of the last fetch: no network call. */
export const useRepoListItems = (repos: CheckoutRepo[]): RepoListItem[] => {
  const statuses = useQueries({
    queries: repos.map((repo) => ({
      ...repoStatusOptions(
        { ownerRepo: repo.ownerRepo, worktree: null },
        "local",
      ),
      enabled: repo.problem === null,
    })),
  });
  return repos.map((repo, index) => {
    const read = statuses[index];
    return {
      repo,
      status: read?.data?.status ?? (read?.isError === true ? null : undefined),
    };
  });
};

/**
 * The local status a mounted screen reads for `checkout`, never read from
 * here: it follows that screen's reads, including those a change triggers.
 */
export const useCachedRepoStatus = (
  checkout: CheckoutRef | null,
): CheckoutSyncResponse | undefined =>
  useQuery({
    queryKey: [
      "repoStatus",
      checkout?.ownerRepo ?? "",
      checkout?.worktree ?? null,
      "local",
    ],
    queryFn: ({ signal }) =>
      getJson<CheckoutSyncResponse>(
        "/api/repos/status",
        checkout === null ? {} : checkoutQuery(checkout),
        signal,
      ),
    enabled: false,
  }).data;

/** The local branches and the worktrees, from git alone. */
export const useRepoBranches = (
  ownerRepo: string,
): UseQueryResult<CheckoutBranchesResponse> =>
  useQuery({
    queryKey: ["repoBranches", ownerRepo],
    queryFn: ({ signal }) =>
      getJson<CheckoutBranchesResponse>(
        "/api/repos/branches",
        { repo: ownerRepo },
        signal,
      ),
  });

/** What each worktree holds, read apart from the branches: one git call per worktree. */
export const useRepoWorktreeStatuses = (
  ownerRepo: string,
): UseQueryResult<CheckoutWorktreeStatusesResponse> =>
  useQuery({
    queryKey: ["repoWorktreeStatuses", ownerRepo],
    queryFn: ({ signal }) =>
      getJson<CheckoutWorktreeStatusesResponse>(
        "/api/repos/worktree-statuses",
        { repo: ownerRepo },
        signal,
      ),
  });

/** The repository's open pull requests, from GitHub: one request. */
export const useRepoPulls = (
  ownerRepo: string,
): UseQueryResult<OpenPullRequestsResponse> =>
  useQuery({
    queryKey: ["repoPulls", ownerRepo],
    queryFn: ({ signal }) =>
      getJson<OpenPullRequestsResponse>(
        "/api/repos/pulls",
        { repo: ownerRepo },
        signal,
      ),
  });

/** The merged or closed pull request of each local branch, from reviewflow: one request, nothing asked without a token. */
export const useRepoSettledPulls = (
  ownerRepo: string,
): UseQueryResult<SettledBranchPullRequestsResponse> =>
  useQuery({
    queryKey: ["repoSettledPulls", ownerRepo],
    queryFn: ({ signal }) =>
      getJson<SettledBranchPullRequestsResponse>(
        "/api/repos/settled-pulls",
        { repo: ownerRepo },
        signal,
      ),
  });

/**
 * A local branch's pull requests, open, merged or closed, from GitHub: one
 * request. Idle without a branch, as on a detached HEAD.
 */
export const useBranchPulls = (
  ownerRepo: string,
  branch: string | null,
): UseQueryResult<BranchPullRequestsResponse> =>
  useQuery({
    queryKey: ["branchPulls", ownerRepo, branch],
    queryFn: ({ signal }) =>
      getJson<BranchPullRequestsResponse>(
        "/api/repos/branch-pulls",
        { repo: ownerRepo, branch: branch ?? "" },
        signal,
      ),
    enabled: branch !== null,
  });

/** GitHub is read again only when the reader asks: a reload, never a pull or a push. */
export const invalidateBranchPulls = async (
  client: QueryClient,
  ownerRepo: string,
): Promise<void> => {
  await client.invalidateQueries({ queryKey: ["branchPulls", ownerRepo] });
};

export const syncRepo = async (
  action: "pull" | "push",
  checkout: CheckoutRef,
): Promise<void> => {
  await postJson(
    `/api/repos/${action}?${new URLSearchParams(checkoutQuery(checkout))}`,
    {},
  );
};

export const commitFiles = (
  checkout: CheckoutRef,
  request: CommitFilesRequest,
): Promise<CommitFilesResponse> =>
  postJson<CommitFilesResponse>(
    `/api/repos/commit-files?${new URLSearchParams(checkoutQuery(checkout))}`,
    request,
  );

/**
 * What removing the worktree would lose, read again on every confirmation. A
 * merged pull request of its branch marks the branch spent.
 */
export const readWorktreeRemovalCheck = async (
  checkout: CheckoutRef,
): Promise<WorktreeRemovalCheck> => {
  const answer = await getJson<WorktreeRemovalStatusResponse>(
    "/api/repos/worktree-status",
    checkoutQuery(checkout),
  );
  return {
    status: answer.status,
    branchSpent: answer.pullRequests.some(({ state }) => state === "MERGED"),
    notice:
      answer.pullRequestsError === null
        ? null
        : `GitHub could not be read (${answer.pullRequestsError}): no pull request proves a commit pushed.`,
  };
};

/** Answered once git removed it; the server's refusal is the error. */
export const removeWorktree = (
  checkout: CheckoutRef,
  deleteBranch: boolean,
): Promise<WorktreeRemovalResult> => {
  const request: WorktreeRemovalRequest = { deleteBranch };
  return postJson<WorktreeRemovalResult>(
    `/api/repos/worktree-remove?${new URLSearchParams(checkoutQuery(checkout))}`,
    request,
  );
};

const repoUrl = (path: string, ownerRepo: string): string =>
  `${path}?${new URLSearchParams({ repo: ownerRepo })}`;

/** Answered once the branches are read again, so the new worktree can be opened. */
export const createWorktree = async (
  client: QueryClient,
  ownerRepo: string,
  request: WorktreeCreationRequest,
): Promise<WorktreeCreationResult> => {
  const created = await postJson<WorktreeCreationResult>(
    repoUrl("/api/repos/worktree-create", ownerRepo),
    request,
  );
  await client.refetchQueries({ queryKey: ["repoBranches", ownerRepo] });
  return created;
};

export const readBranchCleanup = (
  ownerRepo: string,
): Promise<BranchCleanupResponse> =>
  getJson<BranchCleanupResponse>("/api/repos/branch-cleanup", {
    repo: ownerRepo,
  });

export const cleanUpBranches = async (
  ownerRepo: string,
  branches: BranchCleanupRequest["branches"],
): Promise<BranchCleanupResult[]> => {
  const { results } = await postJson<BranchCleanupResultsResponse>(
    repoUrl("/api/repos/branch-cleanup", ownerRepo),
    { branches },
  );
  return results;
};

export const restoreBranches = async (
  ownerRepo: string,
  names: string[],
): Promise<void> => {
  await postJson(repoUrl("/api/repos/branch-restore", ownerRepo), { names });
};

/**
 * What a pull, a push or a reload moves: every read of the repository's
 * checkouts, its branches and its row.
 */
export const invalidateRepo = async (
  client: QueryClient,
  ownerRepo: string,
): Promise<void> => {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["repoStatus", ownerRepo] }),
    client.invalidateQueries({ queryKey: ["repoDiff", ownerRepo] }),
    client.invalidateQueries({ queryKey: ["repoCommits", ownerRepo] }),
    client.invalidateQueries({ queryKey: ["repoBranches", ownerRepo] }),
    client.invalidateQueries({ queryKey: ["repoWorktreeStatuses", ownerRepo] }),
    client.invalidateQueries({ queryKey: reposQueryKey }),
  ]);
};

/** Scans the repositories folders again, past the server's cache, and shows the answer. */
export const refreshRepos = async (client: QueryClient): Promise<void> => {
  const answer = await getJson<CheckoutReposResponse>("/api/repos", {
    refresh: "1",
  });
  client.setQueryData(reposQueryKey, answer);
};

/** Past this age, a visit scans the folders again: a clone made in a terminal shows. */
const scanMaxAgeMs = 10 * 60_000;

const isScanOutdated = (scannedAt: string): boolean =>
  Date.now() - Date.parse(scannedAt) > scanMaxAgeMs;

/**
 * Scans the folders again in the background when the listing shown comes from
 * an old scan; `refetch` scans on demand.
 */
export const useReposScan = (
  listing: CheckoutReposResponse | undefined,
): UseQueryResult<true> => {
  const client = useQueryClient();
  return useQuery({
    queryKey: ["reposScan"],
    queryFn: async () => {
      await refreshRepos(client);
      return true as const;
    },
    enabled: listing !== undefined && isScanOutdated(listing.scannedAt),
    staleTime: scanMaxAgeMs,
    retry: false,
  });
};

/** The folders of the home directory holding checkouts that `repoPaths` does not list. */
export const readRepoPathSuggestions =
  (): Promise<RepoPathSuggestionsResponse> =>
    getJson<RepoPathSuggestionsResponse>("/api/config/repo-paths/suggestions");

/** What a pull request screen reads from the checkout, refused while there was none. */
const checkoutReads = new Set<unknown>([
  "diff",
  "diffs",
  "readingOrder",
  "impacts",
]);

/**
 * Clones into one of the repositories folders, answered once git is done;
 * the listing, the banner and the refused reads of the repository's pull
 * requests are then read again.
 */
export const cloneRepository = async (
  client: QueryClient,
  request: CloneRepositoryRequest,
): Promise<CloneRepositoryResponse> => {
  const answer = await postJson<CloneRepositoryResponse>(
    "/api/repos/clone",
    request,
  );
  await Promise.all([
    client.invalidateQueries({ queryKey: reposQueryKey }),
    client.invalidateQueries({
      queryKey: repoAttachmentKey(request.ownerRepo),
    }),
    client.invalidateQueries({
      predicate: ({ queryKey }) =>
        queryKey[0] === "pullRequest" &&
        queryKey[1] === request.ownerRepo &&
        checkoutReads.has(queryKey[3]),
    }),
  ]);
  return answer;
};
