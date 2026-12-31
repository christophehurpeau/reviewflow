/* oxlint-disable typescript/require-await */
import { describe, expect, test, vi } from "vitest";
import type {
  BranchPullRequestCandidate,
  CheckoutBranch,
  CheckoutWorktree,
  WorktreeRemovalStatus,
} from "@reviewflow/sdk";
import {
  cleanUpBranches,
  readBranchCleanup,
  restoreBranches,
} from "./branchCleanup.ts";
import type { PullRequestOperations, RouteDeps } from "./routes.ts";

const checkout = "/repo";
const ownerRepo = "christophehurpeau/widgets";

const branch = (
  name: string,
  overrides: Partial<CheckoutBranch> = {},
): CheckoutBranch => ({
  name,
  sha: `sha-${name}`,
  upstream: `origin/${name}`,
  ahead: null,
  behind: null,
  upstreamGone: true,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: "x", committedAt: "2026-11-08T10:00:00.000Z" },
  ...overrides,
});

const pullRequest = (
  state: BranchPullRequestCandidate["state"],
): BranchPullRequestCandidate => ({
  number: 7,
  title: "Feat",
  state,
  isDraft: false,
  sha: "head",
  baseRefName: "main",
  author: "ada",
  updatedAt: "2026-11-08T10:00:00.000Z",
  mergedAt: null,
  closedAt: null,
  commitOids: [],
});

const linkedWorktree: CheckoutWorktree = {
  path: "/linked",
  main: false,
  branch: "feat",
  headSha: "sha-feat",
  lock: null,
  prunable: false,
};

const cleanStatus: WorktreeRemovalStatus = {
  path: "/linked",
  main: false,
  branch: "feat",
  modified: 0,
  untracked: 0,
  uncommittedFiles: [],
  unpushedCommits: 0,
  lock: null,
  processesInside: [],
  localOnlyIgnored: [],
};

const makeRequest = (
  branches: CheckoutBranch[],
  overrides: Partial<PullRequestOperations> = {},
) => {
  const operations = {
    readBranches: vi.fn(async () => ({
      base: { name: "main", ref: "origin/main", sha: "base" },
      worktrees: [linkedWorktree],
      branches,
    })),
    fetchBranchPullRequests: vi.fn(async () => [pullRequest("MERGED")]),
    linkBranchPullRequests: vi.fn<
      PullRequestOperations["linkBranchPullRequests"]
    >(async ({ pullRequests }) => pullRequests),
    countUnsavedCommits: vi.fn(async () => 0),
    readWorktreeRemovalStatus: vi.fn(async () => cleanStatus),
    prepareWorktreeRemoval: vi.fn(async () => "plan"),
    completeWorktreeRemoval: vi.fn(async () => ({ branchError: null })),
    deleteBranchAt: vi.fn(async () => undefined),
    restoreBranchAt: vi.fn(async () => undefined),
    ...overrides,
  } as unknown as PullRequestOperations;
  const deps = {
    operations,
    transport: {},
    reviewflow: { lookup: vi.fn(async () => null) },
  } as unknown as RouteDeps;
  return { deps, ownerRepo, checkout };
};

const feat = { name: "feat", sha: "sha-feat" };

describe("readBranchCleanup", () => {
  test("lists the spent branches with what proves them, never an open pull request's", async () => {
    const request = makeRequest(
      [
        branch("feat"),
        branch("live"),
        branch("current", { upstreamGone: false }),
      ],
      {
        fetchBranchPullRequests: vi.fn(async (_transport, _repo, name) => [
          pullRequest(name === "live" ? "OPEN" : "MERGED"),
        ]),
      },
    );

    expect(await readBranchCleanup(request)).toEqual({
      candidates: [
        {
          ...feat,
          merged: false,
          pullRequest: { number: 7, title: "Feat", state: "MERGED" },
          unsavedCommits: 0,
          worktree: null,
        },
      ],
      pullRequestsError: null,
    });
    expect(request.deps.operations.countUnsavedCommits).toHaveBeenCalledWith({
      cwd: checkout,
      sha: "sha-feat",
      pullRequestHeads: [{ number: 7, sha: "head" }],
    });
  });

  test("asks neither git nor GitHub about a branch the base holds", async () => {
    const request = makeRequest([
      branch("feat", { merged: true, upstreamGone: false }),
    ]);
    expect(await readBranchCleanup(request)).toMatchObject({
      candidates: [{ name: "feat", merged: true, unsavedCommits: 0 }],
    });
    const { operations } = request.deps;
    expect(operations.countUnsavedCommits).not.toHaveBeenCalled();
    expect(operations.fetchBranchPullRequests).not.toHaveBeenCalled();
  });

  test("proves nothing by GitHub when it cannot be read, and says so", async () => {
    const request = makeRequest([branch("feat")], {
      fetchBranchPullRequests: vi.fn(async () => {
        throw new Error("rate limited");
      }),
      countUnsavedCommits: vi.fn(async () => 2),
    });
    expect(await readBranchCleanup(request)).toMatchObject({
      candidates: [{ name: "feat", pullRequest: null, unsavedCommits: 2 }],
      pullRequestsError: "rate limited",
    });
  });
});

describe("cleanUpBranches", () => {
  test("removes the worktree, then the branch at the commit listed", async () => {
    const request = makeRequest([branch("feat", { worktreePath: "/linked" })]);
    expect(await cleanUpBranches(request, [feat])).toEqual([
      { ...feat, removedWorktree: "/linked", error: null },
    ]);
    const { operations } = request.deps;
    expect(operations.prepareWorktreeRemoval).toHaveBeenCalledWith({
      worktree: "/linked",
      pullRequestHeads: [{ number: 7, sha: "head" }],
      deleteBranch: false,
    });
    expect(operations.completeWorktreeRemoval).toHaveBeenCalledWith("plan");
    expect(operations.deleteBranchAt).toHaveBeenCalledWith({
      cwd: checkout,
      ...feat,
    });
  });

  test.each([
    [
      "commits saved nowhere",
      branch("feat"),
      { countUnsavedCommits: vi.fn(async () => 1) },
    ],
    [
      "a dirty worktree",
      branch("feat", { worktreePath: "/linked" }),
      {
        readWorktreeRemovalStatus: vi.fn(async () => ({
          ...cleanStatus,
          modified: 1,
        })),
      },
    ],
    ["moved since it was listed", branch("feat", { sha: "newer" }), {}],
    ["no longer spent", branch("feat", { upstreamGone: false }), {}],
  ])(
    "deletes nothing of a branch with %s",
    async (_name, listed, overrides) => {
      const request = makeRequest([listed], overrides);
      expect(await cleanUpBranches(request, [feat])).toEqual([
        { ...feat, removedWorktree: null, error: expect.any(String) },
      ]);
      const { operations } = request.deps;
      expect(operations.completeWorktreeRemoval).not.toHaveBeenCalled();
      expect(operations.deleteBranchAt).not.toHaveBeenCalled();
    },
  );

  test("goes on after a branch git refuses to delete", async () => {
    const request = makeRequest([branch("feat"), branch("other")], {
      deleteBranchAt: vi.fn<PullRequestOperations["deleteBranchAt"]>(
        async ({ name }) => {
          if (name === "feat") throw new Error("refused");
        },
      ),
    });
    expect(
      await cleanUpBranches(request, [
        feat,
        { name: "other", sha: "sha-other" },
      ]),
    ).toMatchObject([
      { name: "feat", error: "refused" },
      { name: "other", error: null },
    ]);
  });
});

describe("restoreBranches", () => {
  test("brings back a branch deleted from here, once, at its commit", async () => {
    const request = makeRequest([branch("restored")]);
    const restored = { name: "restored", sha: "sha-restored" };
    await cleanUpBranches(request, [restored]);

    await restoreBranches(request.deps, checkout, ["restored"]);
    expect(request.deps.operations.restoreBranchAt).toHaveBeenCalledWith({
      cwd: checkout,
      ...restored,
    });
    await expect(
      restoreBranches(request.deps, checkout, ["restored"]),
    ).rejects.toThrow("restored was not deleted from here");
  });
});
