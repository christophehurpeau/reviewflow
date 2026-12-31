import { describe, expect, it } from "vitest";
import type { BranchCleanupCandidate } from "./branchCleanup.ts";
import {
  branchCleanupRefusals,
  isBranchCleanupSuggested,
  isSpentBranch,
} from "./branchCleanup.ts";
import type { CheckoutBranch } from "./overview.ts";

const base = { name: "main", ref: "origin/main", sha: "base" };

const branch = (overrides: Partial<CheckoutBranch>): CheckoutBranch => ({
  name: "feat",
  sha: "tip",
  upstream: "origin/feat",
  ahead: 0,
  behind: 0,
  upstreamGone: false,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: "x", committedAt: "2026-11-08T10:00:00.000Z" },
  ...overrides,
});

describe("isSpentBranch", () => {
  it.each([
    ["merged after a push", branch({ merged: true }), false],
    [
      "left without a commit of its own nor a worktree",
      branch({ merged: true, upstream: null }),
      false,
    ],
    ["whose remote branch is gone", branch({ upstreamGone: true }), false],
    ["whose pull request is settled", branch({}), true],
  ])("is true for a branch %s", (_name, candidate, settled) => {
    expect(isSpentBranch(candidate, base, settled)).toBe(true);
  });

  it.each([
    ["in progress", branch({})],
    [
      "never pushed that a worktree has out",
      branch({ merged: true, upstream: null, worktreePath: "/w" }),
    ],
    [
      "only tracking the base that a worktree has out",
      branch({ merged: true, upstream: base.ref, worktreePath: "/w" }),
    ],
    ["at the base's commit", branch({ merged: true, sha: base.sha })],
    ["that is the base", branch({ name: "main", upstreamGone: true })],
  ])("is false for a branch %s", (_name, candidate) => {
    expect(isSpentBranch(candidate, base, false)).toBe(false);
  });
});

const candidate = (
  overrides: Partial<BranchCleanupCandidate>,
): BranchCleanupCandidate => ({
  name: "feat",
  sha: "tip",
  merged: false,
  pullRequest: { number: 7, title: "Feat", state: "MERGED" },
  unsavedCommits: 0,
  worktree: null,
  ...overrides,
});

describe("branchCleanupRefusals", () => {
  it("refuses unsaved commits, then what holds the worktree", () => {
    expect(
      branchCleanupRefusals(
        candidate({
          unsavedCommits: 2,
          worktree: { path: "/w", refusals: ["dirty"], localOnlyIgnored: [] },
        }),
      ),
    ).toEqual([
      "2 commits are in no remote branch and in no pull request.",
      "dirty",
    ]);
  });
});

describe("isBranchCleanupSuggested", () => {
  it("suggests a merged branch, by its commits or its pull request", () => {
    expect(isBranchCleanupSuggested(candidate({}))).toBe(true);
    expect(
      isBranchCleanupSuggested(candidate({ merged: true, pullRequest: null })),
    ).toBe(true);
  });

  it("leaves to the reader a closed pull request, or a worktree holding ignored files", () => {
    expect(
      isBranchCleanupSuggested(
        candidate({
          pullRequest: { number: 7, title: "Feat", state: "CLOSED" },
        }),
      ),
    ).toBe(false);
    expect(
      isBranchCleanupSuggested(
        candidate({
          worktree: {
            path: "/w",
            refusals: [],
            localOnlyIgnored: [{ kind: "file", path: ".env" }],
          },
        }),
      ),
    ).toBe(false);
  });

  it("never suggests what is refused", () => {
    expect(isBranchCleanupSuggested(candidate({ unsavedCommits: 1 }))).toBe(
      false,
    );
  });
});
