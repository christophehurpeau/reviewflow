import { describe, expect, it } from "vitest";
import type {
  CheckoutBranch,
  CheckoutWorktree,
  OpenPullRequest,
} from "./overview.ts";
import { worktreeCreationOf } from "./worktreeCreation.ts";

const ownerRepo = "christophehurpeau/widgets";

const pullRequest: OpenPullRequest = {
  number: 7,
  title: "Feat",
  isDraft: false,
  headRefName: "feat/x",
  headOwnerRepo: ownerRepo,
  author: "ada",
  authorAvatarUrl: null,
  updatedAt: "2026-11-08T10:00:00.000Z",
};

const branch: CheckoutBranch = {
  name: "feat/x",
  sha: "a1",
  upstream: null,
  ahead: null,
  behind: null,
  upstreamGone: false,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: "x", committedAt: "2026-11-08T10:00:00.000Z" },
};

const worktree = (overrides: Partial<CheckoutWorktree>): CheckoutWorktree => ({
  path: "/repo/.claude/worktrees/feat+x",
  main: false,
  branch: "feat/x",
  headSha: "a1",
  lock: null,
  prunable: false,
  ...overrides,
});

const creationOf = (
  asked: OpenPullRequest,
  branches: CheckoutBranch[],
  worktrees: CheckoutWorktree[],
) => worktreeCreationOf(ownerRepo, asked, { base: null, branches, worktrees });

describe("worktreeCreationOf", () => {
  it("asks for the local branch when there is one, else for the pull request", () => {
    expect(creationOf(pullRequest, [branch], [])).toEqual({ branch: "feat/x" });
    expect(creationOf(pullRequest, [], [])).toEqual({ pullRequest: 7 });
  });

  it("asks for nothing once a worktree has it out, unless its directory is gone", () => {
    expect(creationOf(pullRequest, [branch], [worktree({})])).toBeNull();
    expect(
      creationOf(pullRequest, [branch], [worktree({ prunable: true })]),
    ).toEqual({ branch: "feat/x" });
  });

  it("never takes a local branch for a fork's of the same name", () => {
    const fork = { ...pullRequest, headOwnerRepo: "eve/widgets" };
    expect(creationOf(fork, [branch], [worktree({})])).toEqual({
      pullRequest: 7,
    });
    expect(
      creationOf(
        fork,
        [branch],
        [worktree({ path: "/repo/.claude/worktrees/pr-7", branch: null })],
      ),
    ).toBeNull();
  });
});
