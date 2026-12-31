import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readCheckoutBranchDiff } from "./checkoutBranchDiff.ts";
import { commitFiles } from "./commitFiles.ts";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";

let repo: GitRepoFixture;

const write = (path: string, content: string): void => {
  writeFileSync(join(repo.path, path), content);
};

/** What the reader sees, and the request committing `paths` of it. */
const readRequest = async (paths: string[]) => {
  const diff = await readCheckoutBranchDiff({
    cwd: repo.path,
    scope: "uncommitted",
  });
  return {
    cwd: repo.path,
    message: "feat: picked",
    headSha: diff.headSha,
    branch: diff.branch,
    files: paths.map((path) => ({
      path,
      fingerprint: diff.fingerprints?.[path] ?? "none",
    })),
  };
};

const committedPaths = (): string[] =>
  repo
    .git(["show", "--name-status", "--format=", "--no-renames", "HEAD"])
    .trim()
    .split("\n");

const statusLines = (): string[] =>
  repo
    .git(["status", "--porcelain", "--untracked-files=all"])
    .split("\n")
    .filter((line) => line !== "");

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

beforeEach(async () => {
  repo = createGitRepo();
  write("kept.txt", "one\n");
  write("edited.txt", "one\n");
  write("deleted.txt", "one\n");
  repo.git(["add", "."]);
  repo.commit();
  write("kept.txt", "two\n");
  write("edited.txt", "two\n");
  rmSync(join(repo.path, "deleted.txt"));
  write("new.txt", "new\n");
  write("[a].txt", "glob\n");
  write("a.txt", "not the glob\n");
  await settle();
});

afterEach(() => {
  repo.remove();
});

describe("commitFiles", () => {
  it("commits the picked files alone: edited, deleted and new", async () => {
    const request = await readRequest(["edited.txt", "deleted.txt", "new.txt"]);
    const { sha } = await commitFiles(request);

    expect(repo.git(["rev-parse", "HEAD"]).trim()).toBe(sha);
    expect(repo.git(["log", "-1", "--format=%s"]).trim()).toBe("feat: picked");
    expect(committedPaths()).toEqual([
      "D\tdeleted.txt",
      "M\tedited.txt",
      "A\tnew.txt",
    ]);
    expect(statusLines()).toEqual([" M kept.txt", "?? [a].txt", "?? a.txt"]);
  });

  it("leaves what else is staged staged, and out of the commit", async () => {
    repo.git(["add", "kept.txt"]);
    await commitFiles(await readRequest(["edited.txt"]));
    expect(committedPaths()).toEqual(["M\tedited.txt"]);
    expect(statusLines()).toContain("M  kept.txt");
  });

  it("takes a path for a name, never for a pattern", async () => {
    await commitFiles(await readRequest(["[a].txt"]));
    expect(committedPaths()).toEqual(["A\t[a].txt"]);
  });

  it("refuses a file written since it was read, and commits nothing", async () => {
    const request = await readRequest(["edited.txt", "new.txt"]);
    write("edited.txt", "an agent wrote this\n");
    await expect(commitFiles(request)).rejects.toThrow(
      "changed since you read it: edited.txt",
    );
    expect(repo.git(["rev-parse", "HEAD"]).trim()).toBe(request.headSha);
    expect(statusLines()).toContain("?? new.txt");
  });

  it("refuses once HEAD moved, or another branch is checked out", async () => {
    const request = await readRequest(["edited.txt"]);
    repo.git(["switch", "--quiet", "-c", "elsewhere"]);
    await expect(commitFiles(request)).rejects.toThrow("elsewhere is at");
    repo.git(["switch", "--quiet", "main"]);
    repo.commit();
    await expect(commitFiles(request)).rejects.toThrow("main is at");
  });

  it("refuses a directory, and a path outside what is uncommitted", async () => {
    mkdirSync(join(repo.path, "src"));
    write("src/a.txt", "a\n");
    const request = await readRequest([]);
    for (const path of ["src", "../outside.txt", "unknown.txt"]) {
      await expect(
        commitFiles({ ...request, files: [{ path, fingerprint: "missing" }] }),
      ).rejects.toThrow(`changed since you read it: ${path}`);
    }
  });

  it("says what a hook refused, and leaves the new files untracked", async () => {
    const hooks = join(repo.path, "..", "hooks");
    mkdirSync(hooks);
    writeFileSync(
      join(hooks, "pre-commit"),
      "#!/bin/sh\necho 'lint: line 1'\necho 'lint: line 2'\nexit 1\n",
    );
    chmodSync(join(hooks, "pre-commit"), 0o755);
    repo.git(["config", "core.hooksPath", hooks]);

    const request = await readRequest(["new.txt"]);
    await expect(commitFiles(request)).rejects.toThrow(
      "lint: line 1\nlint: line 2",
    );
    expect(repo.git(["rev-parse", "HEAD"]).trim()).toBe(request.headSha);
    expect(statusLines()).toContain("?? new.txt");
  });

  it("needs a message and a file", async () => {
    const request = await readRequest(["new.txt"]);
    await expect(commitFiles({ ...request, message: " " })).rejects.toThrow(
      "message",
    );
    await expect(commitFiles({ ...request, files: [] })).rejects.toThrow(
      "no file",
    );
  });
});

describe("the fingerprints of an uncommitted diff", () => {
  it("cover both paths of a staged rename", async () => {
    repo.git(["checkout", "--quiet", "--", "."]);
    repo.git(["mv", "kept.txt", "renamed.txt"]);
    await settle();
    await commitFiles(await readRequest(["kept.txt", "renamed.txt"]));
    expect(committedPaths()).toEqual(["D\tkept.txt", "A\trenamed.txt"]);
  });
});
