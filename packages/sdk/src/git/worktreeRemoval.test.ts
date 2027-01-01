import { execFileSync, spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  uncommittedFilesChangedRefusal,
  uncommittedFilesLimit,
} from "../checkout/worktreeRemoval.ts";
import { parseProcessTable } from "./processTable.ts";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";
import {
  completeWorktreeRemoval,
  isSshConnectionMaster,
  launcherOf,
  listProcessesInside,
  prepareWorktreeRemoval,
  readWorktreeRemovalStatus,
} from "./worktreeRemoval.ts";

let repo: GitRepoFixture;

beforeEach(() => {
  repo = createGitRepo();
  // main as pushed: a worktree branched from it starts with nothing of its own
  repo.git(["update-ref", "refs/remotes/origin/main", "main"]);
});

afterEach(() => {
  repo.remove();
});

const addWorktree = (name: string, branch: string | null): string => {
  const path = join(repo.path, "..", name);
  repo.git(
    branch === null
      ? ["worktree", "add", "--quiet", "--detach", path]
      : ["worktree", "add", "--quiet", "-b", branch, path],
  );
  return realpathSync(path);
};

describe("readWorktreeRemovalStatus", () => {
  it("reads a clean linked worktree and its branch", async () => {
    const worktree = addWorktree("linked", "feat");

    expect(await readWorktreeRemovalStatus({ worktree })).toEqual({
      path: worktree,
      main: false,
      branch: "feat",
      modified: 0,
      untracked: 0,
      uncommittedFiles: [],
      unpushedCommits: 0,
      lock: null,
      // no `lsof` on Windows: unknown
      processesInside: process.platform === "win32" ? null : expect.any(Array),
      localOnlyIgnored: [],
    });
  });

  it("marks the main checkout", async () => {
    expect(
      await readWorktreeRemovalStatus({ worktree: repo.path }),
    ).toMatchObject({ main: true });
  });

  it("reads this worktree's lock and not a sibling's", async () => {
    const worktree = addWorktree("linked", "feat");
    const sibling = addWorktree("sibling", "other");
    repo.git(["worktree", "lock", "--reason", "sibling lock", sibling]);
    expect(await readWorktreeRemovalStatus({ worktree })).toMatchObject({
      lock: null,
    });

    repo.git(["worktree", "lock", "--reason", "claude session", worktree]);
    expect(await readWorktreeRemovalStatus({ worktree })).toMatchObject({
      lock: "claude session",
    });
    repo.git(["worktree", "unlock", worktree]);
    repo.git(["worktree", "unlock", sibling]);
  });

  it("counts modified and untracked files apart", async () => {
    const worktree = addWorktree("linked", "feat");
    writeFileSync(join(worktree, "tracked.md"), "first");
    repo.git(["add", "tracked.md"], worktree);
    repo.git(["commit", "--quiet", "-m", "chore: add"], worktree);
    writeFileSync(join(worktree, "tracked.md"), "changed");
    writeFileSync(join(worktree, "one.md"), "new");
    writeFileSync(join(worktree, "two.md"), "new");

    expect(await readWorktreeRemovalStatus({ worktree })).toMatchObject({
      modified: 1,
      untracked: 2,
    });
  });

  it("reports no branch on a detached HEAD, and counts its own commits", async () => {
    const worktree = addWorktree("linked", null);
    repo.commit(worktree);

    expect(await readWorktreeRemovalStatus({ worktree })).toMatchObject({
      branch: null,
      unpushedCommits: 1,
    });
  });

  it("does not count a commit another remote branch or a kept sha holds", async () => {
    const worktree = addWorktree("linked", "feat");
    repo.commit(worktree);
    const head = repo.git(["rev-parse", "HEAD"], worktree).trim();
    await expect(
      readWorktreeRemovalStatus({ worktree }),
    ).resolves.toMatchObject({ unpushedCommits: 1 });
    await expect(
      readWorktreeRemovalStatus({ worktree, keptShas: [head] }),
    ).resolves.toMatchObject({ unpushedCommits: 0 });

    repo.git(["update-ref", "refs/remotes/origin/elsewhere", "feat"]);
    await expect(
      readWorktreeRemovalStatus({ worktree }),
    ).resolves.toMatchObject({ unpushedCommits: 0 });
  });

  it("fetches a pull request head GitHub has and the worktree lacks, and counts what it holds as pushed", async () => {
    const worktree = addWorktree("linked", "feat");
    repo.commit(worktree);
    const head = repo.git(["rev-parse", "HEAD"], worktree).trim();
    // GitHub's copy: the branch pushed, then "Update branch" ran on it
    const origin = join(repo.path, "..", "origin.git");
    repo.git(["init", "--quiet", "--bare", origin]);
    repo.git(["remote", "set-url", "origin", origin]);
    repo.git(["push", "--quiet", origin, `${head}:refs/heads/feat`]);
    const updated = execFileSync(
      "git",
      ["commit-tree", `${head}^{tree}`, "-p", head, "-m", "update branch"],
      {
        cwd: origin,
        encoding: "utf8",
        env: {
          ...env,
          GIT_AUTHOR_NAME: "github",
          GIT_AUTHOR_EMAIL: "github@reviewflow.invalid",
          GIT_COMMITTER_NAME: "github",
          GIT_COMMITTER_EMAIL: "github@reviewflow.invalid",
        },
      },
    ).trim();
    execFileSync("git", ["update-ref", "refs/pull/7/head", updated], {
      cwd: origin,
    });
    execFileSync("git", ["update-ref", "-d", "refs/heads/feat"], {
      cwd: origin,
    });
    // the head branch deleted, and pruned here
    repo.git(["update-ref", "-d", "refs/remotes/origin/feat"]);

    await expect(
      readWorktreeRemovalStatus({ worktree, keptShas: [updated] }),
    ).resolves.toMatchObject({ unpushedCommits: 1 });
    await expect(
      readWorktreeRemovalStatus({
        worktree,
        pullRequestHeads: [{ number: 7, sha: updated }],
      }),
    ).resolves.toMatchObject({ unpushedCommits: 0 });
  });

  it("names the ignored paths that exist only in this worktree, a directory as one entry", async () => {
    const worktree = addWorktree("linked", "feat");
    writeFileSync(
      join(worktree, ".gitignore"),
      "*.local\ncache/\nnotes/\nnode_modules/\nios/\n",
    );
    repo.git(["add", ".gitignore"], worktree);
    repo.git(["commit", "--quiet", "-m", "chore: ignore"], worktree);
    repo.git(["update-ref", "refs/remotes/origin/feat", "feat"]);
    writeFileSync(join(worktree, "plan.local"), "only here");
    writeFileSync(join(repo.path, "env.local"), "shared");
    symlinkSync(join(repo.path, "env.local"), join(worktree, "env.local"));
    mkdirSync(join(repo.path, "cache"));
    mkdirSync(join(worktree, "cache"));
    writeFileSync(join(worktree, "cache", "entry"), "regenerable");
    mkdirSync(join(worktree, "notes", "deep"), { recursive: true });
    writeFileSync(join(worktree, "notes", "top.md"), "only here");
    writeFileSync(join(worktree, "notes", "deep", "plan.md"), "only here");
    mkdirSync(join(worktree, "node_modules", "pkg"), { recursive: true });
    writeFileSync(join(worktree, "node_modules", "pkg", "index.js"), "");
    mkdirSync(join(worktree, "ios", "App"), { recursive: true });
    writeFileSync(join(worktree, "ios", "App", "main.swift"), "");
    mkdirSync(join(worktree, "ios", "Pods", "Lib"), { recursive: true });
    writeFileSync(join(worktree, "ios", "Pods", "Lib", "a.m"), "");

    const status = await readWorktreeRemovalStatus({ worktree });

    expect(status.localOnlyIgnored).toEqual([
      { kind: "directory", path: "ios", files: 1 },
      { kind: "directory", path: "notes", files: 2 },
      { kind: "file", path: "plan.local" },
      { kind: "regenerable", path: "ios/Pods" },
      { kind: "regenerable", path: "node_modules" },
    ]);
  });
});

describe("listProcessesInside", () => {
  it.runIf(process.platform === "win32")("cannot tell on Windows", async () => {
    expect(await listProcessesInside(repo.path)).toBeNull();
  });

  // naming a process needs `lsof`, which Windows does not have
  // on a busy machine `ps` can time out, which only leaves the bare names
  it.skipIf(process.platform === "win32")(
    "names a process whose working directory is inside",
    { retry: 2 },
    async () => {
      const worktree = addWorktree("linked", "feat");
      const before = await listProcessesInside(worktree);
      const child = spawn("sleep", ["30"], { cwd: worktree });
      try {
        // lsof sees the child once it has started
        await new Promise((resolve) => {
          child.once("spawn", resolve);
        });
        const during = await listProcessesInside(worktree);
        expect(before).toEqual([]);
        // launchedBy is whatever runs the suite: a terminal app, tmux or ci
        expect(during).toHaveLength(1);
        expect(during?.[0]).toMatchObject({
          pid: child.pid,
          command: "sleep 30",
          startedAt: expect.any(String),
        });
        const startedAgo =
          Date.now() - Date.parse(during?.[0]?.startedAt ?? "");
        expect(startedAgo).toBeGreaterThanOrEqual(0);
        expect(startedAgo).toBeLessThan(60_000);
      } finally {
        child.kill();
      }
    },
  );
});

/** Read from a mac whose iTerm2 restored its tabs after a reboot. */
const psTable = `
    1     0 02-04:02:34 /sbin/launchd
  774     1 02-04:01:35 /Applications/iTerm.app/Contents/MacOS/iTerm2
 1161   774 02-04:01:13 /Users/me/Library/Application Support/iTerm2/iTermServer-3.7.7
 1171  1161 02-04:01:13 /usr/bin/login
 1172  1171 02-04:01:13 -zsh
34753  1172    05:42:31 caffeinate
 2166     1 02-04:00:22 /Applications/Visual Studio Code.app/Contents/MacOS/Code
 2190  2166    01:00:00 /Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper (Plugin).app/Contents/MacOS/Code Helper (Plugin)
 2200  2190       00:07 /bin/zsh
 3000     1 01:00:00 tmux
 3001  3000       12:00 -zsh
`;

describe("isSshConnectionMaster", () => {
  it("recognizes the title ssh gives its connection master, and nothing else", () => {
    expect(
      isSshConnectionMaster("ssh: /Users/me/.ssh/main-git@github.com:22 [mux]"),
    ).toBe(true);
    expect(isSshConnectionMaster("ssh git@github.com")).toBe(false);
    expect(isSshConnectionMaster("ssh -O exit git@github.com [mux]")).toBe(
      false,
    );
    expect(isSshConnectionMaster("")).toBe(false);
  });
});

describe("parseProcessTable", () => {
  it("reads the parent, the elapsed time in every etime form and a path with spaces", () => {
    const table = parseProcessTable(psTable);
    expect(table.get(1161)).toEqual({
      parentPid: 774,
      elapsedSeconds: ((2 * 24 + 4) * 60 + 1) * 60 + 13,
      executable:
        "/Users/me/Library/Application Support/iTerm2/iTermServer-3.7.7",
    });
    expect(table.get(34_753)?.elapsedSeconds).toBe((5 * 60 + 42) * 60 + 31);
    expect(table.get(2200)?.elapsedSeconds).toBe(7);
    expect(table.get(3000)?.elapsedSeconds).toBe(3600);
  });
});

describe("launcherOf", () => {
  const table = parseProcessTable(psTable);

  it("names the first app bundle up the parent chain", () => {
    expect(launcherOf(table, 1172)).toBe("iTerm");
    expect(launcherOf(table, 34_753)).toBe("iTerm");
    expect(launcherOf(table, 2200)).toBe("Visual Studio Code");
  });

  it("names the root of the tree when no app bundle is in it", () => {
    expect(launcherOf(table, 3001)).toBe("tmux");
  });

  it("names nothing for a child of init or an unknown process", () => {
    expect(launcherOf(table, 3000)).toBeNull();
    expect(launcherOf(table, 99_999)).toBeNull();
  });
});

describe("prepareWorktreeRemoval and completeWorktreeRemoval", () => {
  it("refuses the main checkout, a dirty worktree, an unpushed commit and a lock", async () => {
    await expect(
      prepareWorktreeRemoval({ worktree: repo.path, deleteBranch: false }),
    ).rejects.toThrow("main checkout");

    const dirty = addWorktree("dirty", "dirty");
    writeFileSync(join(dirty, "new.md"), "x");
    await expect(
      prepareWorktreeRemoval({ worktree: dirty, deleteBranch: false }),
    ).rejects.toThrow("1 untracked file: git would refuse");

    const ahead = addWorktree("ahead", "ahead");
    repo.commit(ahead);
    await expect(
      prepareWorktreeRemoval({ worktree: ahead, deleteBranch: false }),
    ).rejects.toThrow("1 commit exists only in this clone");

    const locked = addWorktree("locked", "locked");
    repo.git(["worktree", "lock", locked]);
    await expect(
      prepareWorktreeRemoval({ worktree: locked, deleteBranch: false }),
    ).rejects.toThrow("git holds this worktree locked,");
    repo.git(["worktree", "unlock", locked]);
  });

  it("removes a clean worktree and deletes its merged branch", async () => {
    const worktree = addWorktree("linked", "feat");

    const plan = await prepareWorktreeRemoval({
      worktree,
      deleteBranch: true,
    });
    const result = await completeWorktreeRemoval(plan);

    expect(result).toEqual({
      path: worktree,
      branch: "feat",
      branchError: null,
    });
    expect(existsSync(worktree)).toBe(false);
    expect(repo.git(["branch", "--list", "feat"]).trim()).toBe("");
  });

  it("keeps the removal when git refuses to delete an unmerged branch", async () => {
    const worktree = addWorktree("linked", "feat");
    repo.commit(worktree);
    const head = repo.git(["rev-parse", "HEAD"], worktree).trim();

    const plan = await prepareWorktreeRemoval({
      worktree,
      keptShas: [head],
      deleteBranch: true,
    });
    const result = await completeWorktreeRemoval(plan);

    expect(existsSync(worktree)).toBe(false);
    expect(result.branch).toBe("feat");
    expect(result.branchError).toContain("not fully merged");
    expect(repo.git(["branch", "--list", "feat"]).trim()).toContain("feat");
  });

  it("leaves the branch alone unless asked", async () => {
    const worktree = addWorktree("linked", "feat");
    const result = await completeWorktreeRemoval(
      await prepareWorktreeRemoval({ worktree, deleteBranch: false }),
    );
    expect(result.branch).toBeNull();
    expect(repo.git(["branch", "--list", "feat"]).trim()).toContain("feat");
  });
});

describe("discarding approved files", () => {
  /** one file per way of being uncommitted, glob characters and spaces included */
  const addDirtyWorktree = (): string => {
    const worktree = addWorktree("dirty", "dirty");
    for (const name of ["edited.md", "deleted.md", "moved.md", "[id].md"]) {
      writeFileSync(join(worktree, name), name);
    }
    repo.git(["add", "."], worktree);
    repo.git(["commit", "--quiet", "-m", "chore: add"], worktree);
    repo.git(["update-ref", "refs/remotes/origin/dirty", "dirty"]);
    writeFileSync(join(worktree, "edited.md"), "changed");
    writeFileSync(join(worktree, "[id].md"), "changed");
    rmSync(join(worktree, "deleted.md"));
    repo.git(["mv", "moved.md", "renamed file.md"], worktree);
    mkdirSync(join(worktree, "new"));
    writeFileSync(join(worktree, "new", "one.md"), "new");
    return worktree;
  };

  it("lists each uncommitted file, a rename as its two halves", async () => {
    const { uncommittedFiles } = await readWorktreeRemovalStatus({
      worktree: addDirtyWorktree(),
    });

    expect(
      uncommittedFiles?.map(({ path, kind }) => `${kind} ${path}`).toSorted(),
    ).toEqual([
      "modified [id].md",
      "modified deleted.md",
      "modified edited.md",
      "modified moved.md",
      "modified renamed file.md",
      "untracked new/one.md",
    ]);
  });

  it("lists none from the limit on, the files of an untracked directory counted", async () => {
    const worktree = addWorktree("many", "many");
    mkdirSync(join(worktree, "new"));
    for (let index = 1; index < uncommittedFilesLimit; index += 1) {
      writeFileSync(join(worktree, "new", String(index)), "");
    }
    const below = await readWorktreeRemovalStatus({ worktree });
    expect(below.uncommittedFiles).toHaveLength(uncommittedFilesLimit - 1);

    writeFileSync(join(worktree, "new", "one more"), "");
    const reached = await readWorktreeRemovalStatus({ worktree });
    expect(reached).toMatchObject({ untracked: 1, uncommittedFiles: null });
  });

  it("lists none with a nested repository inside", async () => {
    const worktree = addWorktree("nesting", "nesting");
    repo.git(["init", "--quiet", join(worktree, "nested")]);
    repo.commit(join(worktree, "nested"));

    expect(await readWorktreeRemovalStatus({ worktree })).toMatchObject({
      untracked: 1,
      uncommittedFiles: null,
    });
  });

  it("removes the worktree once every file is approved", async () => {
    const worktree = addDirtyWorktree();
    const { uncommittedFiles } = await readWorktreeRemovalStatus({ worktree });

    const plan = await prepareWorktreeRemoval({
      worktree,
      deleteBranch: false,
      discardFiles: uncommittedFiles ?? [],
    });
    expect(existsSync(join(worktree, "new", "one.md"))).toBe(true);
    await completeWorktreeRemoval(plan);

    expect(existsSync(worktree)).toBe(false);
  });

  it("refuses with a file left out or written again since, and discards nothing", async () => {
    const worktree = addDirtyWorktree();
    const { uncommittedFiles } = await readWorktreeRemovalStatus({ worktree });
    const discardFiles = uncommittedFiles ?? [];

    await expect(
      prepareWorktreeRemoval({
        worktree,
        deleteBranch: false,
        discardFiles: discardFiles.slice(1),
      }),
    ).rejects.toThrow(uncommittedFilesChangedRefusal);

    writeFileSync(join(worktree, "edited.md"), "changed again");
    await expect(
      prepareWorktreeRemoval({ worktree, deleteBranch: false, discardFiles }),
    ).rejects.toThrow(uncommittedFilesChangedRefusal);
    expect(existsSync(join(worktree, "new", "one.md"))).toBe(true);
  });

  it("discards nothing when a file is written between the refusals and the removal", async () => {
    const worktree = addDirtyWorktree();
    const { uncommittedFiles } = await readWorktreeRemovalStatus({ worktree });
    const plan = await prepareWorktreeRemoval({
      worktree,
      deleteBranch: false,
      discardFiles: uncommittedFiles ?? [],
    });
    writeFileSync(join(worktree, "late.md"), "late");

    await expect(completeWorktreeRemoval(plan)).rejects.toThrow(
      uncommittedFilesChangedRefusal,
    );
    expect(existsSync(join(worktree, "new", "one.md"))).toBe(true);
    expect(existsSync(join(worktree, "late.md"))).toBe(true);
  });

  it("brings back a tracked directory an untracked file stands for", async () => {
    const worktree = addWorktree("swapped", "swapped");
    mkdirSync(join(worktree, "docs"));
    writeFileSync(join(worktree, "docs", "a.md"), "a");
    repo.git(["add", "."], worktree);
    repo.git(["commit", "--quiet", "-m", "chore: add"], worktree);
    repo.git(["update-ref", "refs/remotes/origin/swapped", "swapped"]);
    rmSync(join(worktree, "docs"), { recursive: true });
    writeFileSync(join(worktree, "docs"), "a file now");
    const { uncommittedFiles } = await readWorktreeRemovalStatus({ worktree });

    await completeWorktreeRemoval(
      await prepareWorktreeRemoval({
        worktree,
        deleteBranch: false,
        discardFiles: uncommittedFiles ?? [],
      }),
    );
    expect(existsSync(worktree)).toBe(false);
  });
});
