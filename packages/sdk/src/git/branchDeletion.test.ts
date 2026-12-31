import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  countUnsavedCommits,
  deleteBranchAt,
  restoreBranchAt,
} from "./branchDeletion.ts";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";

let repo: GitRepoFixture;

const shaOf = (ref: string): string => repo.git(["rev-parse", ref]).trim();

beforeEach(() => {
  repo = createGitRepo();
  repo.git(["update-ref", "refs/remotes/origin/main", "main"]);
  repo.git(["switch", "--quiet", "-c", "feat"]);
  repo.commit();
  repo.commit();
  repo.git(["switch", "--quiet", "main"]);
});

afterEach(() => {
  repo.remove();
});

describe("countUnsavedCommits", () => {
  it("counts the commits no remote branch and no pull request head holds", async () => {
    const cwd = repo.path;
    const sha = shaOf("feat");
    const count = (head: string | null): Promise<number> =>
      countUnsavedCommits({
        cwd,
        sha,
        pullRequestHeads: head === null ? [] : [{ number: 7, sha: head }],
      });

    expect(await count(null)).toBe(2);
    expect(await count(shaOf("feat~1"))).toBe(1);
    expect(await count(sha)).toBe(0);
  });

  it("throws rather than answering for a commit it cannot read", async () => {
    await expect(
      countUnsavedCommits({
        cwd: repo.path,
        sha: "a".repeat(40),
        pullRequestHeads: [],
      }),
    ).rejects.toThrow();
  });
});

describe("deleteBranchAt", () => {
  it("deletes a branch git does not see as merged, and restores it at its commit", async () => {
    const target = { cwd: repo.path, name: "feat", sha: shaOf("feat") };

    await deleteBranchAt(target);
    expect(repo.git(["branch", "--list", "feat"])).toBe("");

    await restoreBranchAt(target);
    expect(shaOf("feat")).toBe(target.sha);
  });

  it("keeps a branch that moved since it was listed", async () => {
    await expect(
      deleteBranchAt({ cwd: repo.path, name: "feat", sha: shaOf("main") }),
    ).rejects.toThrow("feat moved since it was listed");
    expect(repo.git(["branch", "--list", "feat"])).not.toBe("");
  });

  it("keeps a branch a worktree has out", async () => {
    repo.git([
      "worktree",
      "add",
      "--quiet",
      join(repo.path, "..", "linked"),
      "feat",
    ]);
    await expect(
      deleteBranchAt({ cwd: repo.path, name: "feat", sha: shaOf("feat") }),
    ).rejects.toThrow();
    expect(repo.git(["branch", "--list", "feat"])).not.toBe("");
  });
});

describe("restoreBranchAt", () => {
  it("refuses a name that exists", async () => {
    await expect(
      restoreBranchAt({ cwd: repo.path, name: "feat", sha: shaOf("main") }),
    ).rejects.toThrow();
  });
});
