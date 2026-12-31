import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";
import { createWorktree } from "./worktreeCreation.ts";

let origin: GitRepoFixture;
let repo: GitRepoFixture;

const headOf = (cwd: string): string =>
  repo.git(["rev-parse", "HEAD"], cwd).trim();

/** The hook every worktree of `repo` runs, whatever it has checked out. */
const writeHook = (script: string): void => {
  const hooks = join(repo.path, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "post-checkout"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(hooks, "post-checkout"), 0o755);
};

beforeEach(() => {
  origin = createGitRepo();
  origin.git(["switch", "--quiet", "-c", "feat/remote"]);
  origin.commit();
  origin.git(["update-ref", "refs/pull/7/head", "HEAD"]);
  origin.git(["switch", "--quiet", "main"]);
  repo = createGitRepo({ remote: origin.path });
});

afterEach(() => {
  repo.remove();
  origin.remove();
});

describe("createWorktree", () => {
  it("checks a local branch out in its own folder, which the main checkout ignores", async () => {
    repo.git(["branch", "feat/x"]);
    const created = await createWorktree({
      cwd: repo.path,
      source: { kind: "branch", name: "feat/x" },
    });

    expect(created).toEqual({
      path: join(repo.path, ".claude/worktrees/feat+x"),
      branch: "feat/x",
      setupError: null,
      hooksSkipped: false,
    });
    expect(repo.git(["branch", "--show-current"], created.path).trim()).toBe(
      "feat/x",
    );
    expect(repo.git(["status", "--porcelain"])).toBe("");
  });

  it("refuses a branch that is not local, one already out, and a folder already there", async () => {
    const create = (name: string) =>
      createWorktree({ cwd: repo.path, source: { kind: "branch", name } });
    await expect(create("nope")).rejects.toThrow("no local branch nope");
    await expect(create("main")).rejects.toThrow("already");
    repo.git(["branch", "feat/x"]);
    mkdirSync(join(repo.path, ".claude/worktrees/feat+x"), { recursive: true });
    await expect(create("feat/x")).rejects.toThrow("already exists");
  });

  it("fetches a pull request's branch and tracks it, never over a local one", async () => {
    const source = { kind: "originBranch", name: "feat/remote" } as const;
    const { path, branch } = await createWorktree({ cwd: repo.path, source });

    expect(branch).toBe("feat/remote");
    expect(headOf(path)).toBe(origin.git(["rev-parse", "feat/remote"]).trim());
    expect(
      repo.git(["rev-parse", "--abbrev-ref", "@{upstream}"], path).trim(),
    ).toBe("origin/feat/remote");
    await expect(createWorktree({ cwd: repo.path, source })).rejects.toThrow(
      "already a local branch",
    );
  });

  it("runs the post-checkout hook, and keeps the worktree when it fails", async () => {
    writeHook("touch ran; echo 'install failed' >&2; exit 3");
    repo.git(["branch", "feat/x"]);
    const { path, setupError } = await createWorktree({
      cwd: repo.path,
      source: { kind: "branch", name: "feat/x" },
    });

    expect(setupError).toContain("install failed");
    expect(existsSync(join(path, "ran"))).toBe(true);
  });

  it("detaches at a fork's head, without running any hook", async () => {
    writeHook("touch ran");
    const { path, ...rest } = await createWorktree({
      cwd: repo.path,
      source: { kind: "fork", number: 7 },
    });

    expect(path).toBe(join(repo.path, ".claude/worktrees/pr-7"));
    expect(rest).toEqual({
      branch: null,
      setupError: null,
      hooksSkipped: true,
    });
    expect(headOf(path)).toBe(origin.git(["rev-parse", "feat/remote"]).trim());
    expect(existsSync(join(path, "ran"))).toBe(false);
  });
});
