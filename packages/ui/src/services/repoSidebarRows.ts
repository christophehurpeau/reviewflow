import type {
  CheckoutBranch,
  CheckoutBranchesResponse,
  CheckoutStatus,
  CheckoutWorktree,
  CheckoutWorktreeStatus,
  OpenPullRequest,
  SettledBranchPullRequest,
} from "@reviewflow/sdk";
import {
  isSpentBranch,
  pullRequestOfBranch,
  pullRequestsWithoutBranch,
} from "@reviewflow/sdk";

export interface WorktreeRow {
  kind: "worktree";
  worktree: CheckoutWorktree;
  /** undefined while the statuses are read; null when git could not read it */
  status: CheckoutStatus | null | undefined;
  pullRequest: OpenPullRequest | null;
}

export interface BranchRow {
  kind: "branch";
  branch: CheckoutBranch;
  pullRequest: OpenPullRequest | null;
  settledPullRequest: SettledBranchPullRequest["pullRequest"] | null;
}

export interface PullRequestRow {
  kind: "pullRequest";
  pullRequest: OpenPullRequest;
}

export type RepoSidebarRow = BranchRow | PullRequestRow | WorktreeRow;

export type RepoSidebarSection =
  | "branches"
  | "cleanup"
  | "pullRequests"
  | "worktrees";

export interface PlacedRow {
  section: RepoSidebarSection;
  row: RepoSidebarRow;
}

export const repoSidebarRowKey = ({ row }: PlacedRow): string => {
  if (row.kind === "worktree") return `worktree:${row.worktree.path}`;
  if (row.kind === "branch") return `branch:${row.branch.name}`;
  return `pullRequest:${String(row.pullRequest.number)}`;
};

const uncommittedCount = ({ status }: WorktreeRow): number =>
  status ? status.modified + status.untracked : 0;

/** The main checkout, then those holding uncommitted files, then by last commit; a missing directory last. */
const sortWorktreeRows = (
  rows: WorktreeRow[],
  branches: CheckoutBranch[],
): WorktreeRow[] => {
  const committedAt = ({ worktree, status }: WorktreeRow): number => {
    const date =
      branches.find(({ name }) => name === worktree.branch)?.lastCommit
        .committedAt ?? status?.commit?.committedAt;
    return date === undefined ? 0 : Date.parse(date);
  };
  const rank = (row: WorktreeRow): number => {
    if (row.worktree.main) return 0;
    if (row.worktree.prunable) return 3;
    return uncommittedCount(row) > 0 ? 1 : 2;
  };
  return rows.toSorted(
    (left, right) =>
      rank(left) - rank(right) || committedAt(right) - committedAt(left),
  );
};

export interface PlaceRepoSidebarRowsParams {
  ownerRepo: string;
  overview: CheckoutBranchesResponse;
  /** null while they are read */
  statuses: CheckoutWorktreeStatus[] | null;
  pullRequests: OpenPullRequest[];
  settledPullRequests: SettledBranchPullRequest[];
}

/**
 * Every row in its section and its order. A branch an openable worktree has
 * out shows as that worktree; one whose work is over goes to the cleanup.
 */
export const placeRepoSidebarRows = ({
  ownerRepo,
  overview: { base, branches, worktrees },
  statuses,
  pullRequests,
  settledPullRequests,
}: PlaceRepoSidebarRowsParams): PlacedRow[] => {
  const settledOf = (name: string): BranchRow["settledPullRequest"] =>
    settledPullRequests.find(({ branch }) => branch === name)?.pullRequest ??
    null;
  const openOf = (name: string): OpenPullRequest | null =>
    pullRequestOfBranch(pullRequests, ownerRepo, name);
  const spentNames = new Set(
    branches
      .filter(
        (branch) =>
          openOf(branch.name) === null &&
          isSpentBranch(branch, base, settledOf(branch.name) !== null),
      )
      .map(({ name }) => name),
  );
  const openablePaths = new Set(
    worktrees.filter(({ prunable }) => !prunable).map(({ path }) => path),
  );

  const worktreeRows = sortWorktreeRows(
    worktrees.map((worktree) => ({
      kind: "worktree",
      worktree,
      status:
        statuses === null
          ? undefined
          : (statuses.find(({ path }) => path === worktree.path)?.status ??
            null),
      pullRequest: worktree.branch === null ? null : openOf(worktree.branch),
    })),
    branches,
  );
  const branchRows = branches
    .filter(
      ({ worktreePath }) =>
        worktreePath === null || !openablePaths.has(worktreePath),
    )
    .map((branch): BranchRow => ({
      kind: "branch",
      branch,
      pullRequest: openOf(branch.name),
      settledPullRequest: settledOf(branch.name),
    }));
  const isSpentWorktree = ({ worktree }: WorktreeRow): boolean =>
    !worktree.main &&
    !worktree.prunable &&
    worktree.branch !== null &&
    spentNames.has(worktree.branch);

  return [
    ...worktreeRows.map((row): PlacedRow => ({
      section: isSpentWorktree(row) ? "cleanup" : "worktrees",
      row,
    })),
    ...branchRows.map((row): PlacedRow => ({
      section: spentNames.has(row.branch.name) ? "cleanup" : "branches",
      row,
    })),
    ...pullRequestsWithoutBranch(pullRequests, ownerRepo, branches).map(
      (pullRequest): PlacedRow => ({
        section: "pullRequests",
        row: { kind: "pullRequest", pullRequest },
      }),
    ),
  ];
};

const pullRequestTexts = (pullRequest: OpenPullRequest | null): string[] =>
  pullRequest === null
    ? []
    : [
        `#${String(pullRequest.number)}`,
        pullRequest.title,
        pullRequest.headRefName,
        pullRequest.author ?? "",
      ];

const searchedTexts = (row: RepoSidebarRow): string[] => {
  if (row.kind === "worktree") {
    return [
      row.worktree.branch ?? "",
      row.worktree.path,
      ...pullRequestTexts(row.pullRequest),
    ];
  }
  if (row.kind === "branch") {
    return [
      row.branch.name,
      ...pullRequestTexts(row.pullRequest),
      ...(row.settledPullRequest === null
        ? []
        : [
            `#${String(row.settledPullRequest.number)}`,
            row.settledPullRequest.title,
          ]),
    ];
  }
  return pullRequestTexts(row.pullRequest);
};

/** On a branch, a folder, or a pull request's number, title and author, case aside. */
export const matchesRepoSidebarSearch = (
  { row }: PlacedRow,
  search: string,
): boolean => {
  const wanted = search.trim().toLowerCase();
  return searchedTexts(row).some((text) => text.toLowerCase().includes(wanted));
};
