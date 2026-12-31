import { describe, expect, it } from "vitest";
import type {
  CheckoutBranch,
  CheckoutStatus,
  CheckoutWorktree,
  OpenPullRequest,
} from "@reviewflow/sdk";
import type { PlaceRepoSidebarRowsParams } from "./repoSidebarRows.ts";
import {
  matchesRepoSidebarSearch,
  placeRepoSidebarRows,
  repoSidebarRowKey,
} from "./repoSidebarRows.ts";

const ownerRepo = "christophehurpeau/widgets";

const branch = (
  name: string,
  overrides: Partial<CheckoutBranch> = {},
): CheckoutBranch => ({
  name,
  sha: `sha-${name}`,
  upstream: `origin/${name}`,
  ahead: 0,
  behind: 0,
  upstreamGone: false,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: "x", committedAt: "2026-11-08T10:00:00.000Z" },
  ...overrides,
});

const worktree = (
  name: string,
  overrides: Partial<CheckoutWorktree> = {},
): CheckoutWorktree => ({
  path: `/w/${name}`,
  main: false,
  branch: name,
  headSha: `sha-${name}`,
  lock: null,
  prunable: false,
  ...overrides,
});

const checkedOut = (
  name: string,
  overrides: Partial<CheckoutBranch> = {},
): CheckoutBranch => branch(name, { worktreePath: `/w/${name}`, ...overrides });

const status = (path: string, modified: number): CheckoutStatus => ({
  path,
  branch: null,
  commit: null,
  upstream: null,
  ahead: null,
  behind: null,
  modified,
  untracked: 0,
});

const pullRequest = (number: number, headRefName: string): OpenPullRequest => ({
  number,
  title: `Title ${String(number)}`,
  isDraft: false,
  headRefName,
  headOwnerRepo: ownerRepo,
  author: "ada",
  authorAvatarUrl: null,
  updatedAt: "2026-11-08T10:00:00.000Z",
});

const place = (
  branches: CheckoutBranch[],
  worktrees: CheckoutWorktree[],
  overrides: Partial<PlaceRepoSidebarRowsParams> = {},
): string[] =>
  placeRepoSidebarRows({
    ownerRepo,
    overview: {
      base: { name: "main", ref: "origin/main", sha: "base" },
      branches,
      worktrees,
    },
    statuses: null,
    pullRequests: [],
    settledPullRequests: [],
    ...overrides,
  }).map((placed) => `${placed.section} ${repoSidebarRowKey(placed)}`);

describe("placeRepoSidebarRows", () => {
  it("orders the worktrees: main, uncommitted, last commit, then missing", () => {
    const old = { subject: "x", committedAt: "2026-01-01T00:00:00.000Z" };
    expect(
      place(
        [
          checkedOut("recent"),
          checkedOut("old", { lastCommit: old }),
          checkedOut("dirty", { lastCommit: old }),
        ],
        [
          worktree("gone", { prunable: true, branch: null }),
          worktree("old"),
          worktree("recent"),
          worktree("dirty"),
          worktree("main", { main: true }),
        ],
        { statuses: [{ path: "/w/dirty", status: status("/w/dirty", 2) }] },
      ),
    ).toEqual([
      "worktrees worktree:/w/main",
      "worktrees worktree:/w/dirty",
      "worktrees worktree:/w/recent",
      "worktrees worktree:/w/old",
      "worktrees worktree:/w/gone",
    ]);
  });

  it("sends what is spent to the cleanup, its worktree in its place, never the main checkout", () => {
    expect(
      place(
        [
          checkedOut("spent", { upstreamGone: true }),
          checkedOut("main-spent", { upstreamGone: true }),
          branch("done", { upstreamGone: true }),
          branch("live"),
        ],
        [worktree("spent"), worktree("main-spent", { main: true })],
      ),
    ).toEqual([
      "worktrees worktree:/w/main-spent",
      "cleanup worktree:/w/spent",
      "cleanup branch:done",
      "branches branch:live",
    ]);
  });

  it("keeps a branch with an open pull request in progress, and lists those without a branch", () => {
    expect(
      place([branch("live", { upstreamGone: true })], [], {
        pullRequests: [pullRequest(1, "live"), pullRequest(2, "elsewhere")],
      }),
    ).toEqual(["branches branch:live", "pullRequests pullRequest:2"]);
  });
});

describe("matchesRepoSidebarSearch", () => {
  const placed = {
    section: "branches",
    row: {
      kind: "branch",
      branch: branch("feat/Cart"),
      pullRequest: pullRequest(482, "feat/Cart"),
      settledPullRequest: null,
    },
  } as const;

  it("matches the branch, or its pull request's number, title and author", () => {
    for (const search of ["cart", "#482", "title 48", "ADA", ""]) {
      expect(matchesRepoSidebarSearch(placed, search)).toBe(true);
    }
    expect(matchesRepoSidebarSearch(placed, "checkout")).toBe(false);
  });
});
