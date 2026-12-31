import { describe, expect, it } from "vitest";
import type { CheckoutRepo, CheckoutStatus } from "@reviewflow/sdk";
import type { RepoListItem } from "./repoListSections.ts";
import {
  matchesRepoSearch,
  repoListSectionOf,
  sortRepoListItems,
} from "./repoListSections.ts";

const item = (
  status: Partial<CheckoutStatus> | null | undefined,
  repo: Partial<CheckoutRepo> = {},
): RepoListItem => ({
  repo: {
    ownerRepo: "christophehurpeau/widgets",
    path: "/repo",
    configured: false,
    branch: "main",
    linkedWorktrees: 0,
    problem: null,
    ...repo,
  },
  status: status && {
    path: "/repo",
    branch: "main",
    commit: null,
    upstream: "origin/main",
    ahead: 0,
    behind: 0,
    modified: 0,
    untracked: 0,
    ...status,
  },
});

const committedAt = (date: string): Partial<CheckoutStatus> => ({
  commit: { shortSha: "abc1234", subject: "x", committedAt: date },
});

describe("repoListSectionOf", () => {
  it.each([
    ["uncommitted changes", { modified: 1 }],
    ["untracked files", { untracked: 1 }],
    ["commits to push", { ahead: 2 }],
    ["a branch never published", { upstream: null, ahead: null, behind: null }],
  ])("puts %s in progress", (_name, status) => {
    expect(repoListSectionOf(item(status))).toBe("inProgress");
  });

  it.each([
    ["clean", {}],
    ["only behind", { behind: 4 }],
    ["on a deleted upstream", { ahead: null, behind: null }],
    [
      "on a clean detached HEAD",
      { branch: null, upstream: null, ahead: null, behind: null },
    ],
  ])("leaves a checkout %s with the others", (_name, status) => {
    expect(repoListSectionOf(item(status))).toBe("others");
  });

  it("leaves a status not read with the others", () => {
    expect(repoListSectionOf(item(undefined))).toBe("others");
    expect(repoListSectionOf(item(null))).toBe("others");
  });

  it("sets apart a checkout that cannot be used", () => {
    expect(repoListSectionOf(item(undefined, { problem: "gone" }))).toBe(
      "unusable",
    );
  });
});

describe("sortRepoListItems", () => {
  it("puts the last commit first, then sorts by name", () => {
    const names = sortRepoListItems([
      item(null, { ownerRepo: "a/unread-b" }),
      item(null, { ownerRepo: "a/unread-a" }),
      item(committedAt("2026-01-01T00:00:00.000Z"), { ownerRepo: "a/old" }),
      item(committedAt("2026-12-01T00:00:00.000Z"), { ownerRepo: "a/new" }),
    ]).map(({ repo }) => repo.ownerRepo);
    expect(names).toEqual(["a/new", "a/old", "a/unread-a", "a/unread-b"]);
  });
});

describe("matchesRepoSearch", () => {
  const repo = { ownerRepo: "christophehurpeau/Widgets", branch: "feat/Cart" };

  it("matches the name or the branch, case and outer spaces aside", () => {
    expect(matchesRepoSearch(repo, " widg ")).toBe(true);
    expect(matchesRepoSearch(repo, "cart")).toBe(true);
    expect(matchesRepoSearch(repo, "")).toBe(true);
    expect(matchesRepoSearch(repo, "gadgets")).toBe(false);
  });

  it("matches a detached HEAD by its name only", () => {
    expect(matchesRepoSearch({ ...repo, branch: null }, "cart")).toBe(false);
  });
});
