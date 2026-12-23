import { describe, expect, it } from "vitest";
import type {
  UncommittedFile,
  WorktreeRemovalStatus,
} from "./worktreeRemoval.ts";
import {
  mainWorktreeRefusal,
  withDiscardedFiles,
  worktreeRemovalRefusal,
  worktreeRemovalRefusals,
} from "./worktreeRemoval.ts";

const status = (
  overrides: Partial<WorktreeRemovalStatus>,
): WorktreeRemovalStatus => ({
  path: "/w",
  main: false,
  branch: "feat",
  modified: 0,
  untracked: 0,
  uncommittedFiles: [],
  unpushedCommits: 0,
  lock: null,
  processesInside: [],
  localOnlyIgnored: [],
  ...overrides,
});

describe("worktreeRemovalRefusals", () => {
  it("lets a clean worktree go, ignored files and an unknown process count included", () => {
    expect(
      worktreeRemovalRefusals(
        status({
          localOnlyIgnored: [{ kind: "file", path: "plan.md" }],
          processesInside: null,
        }),
      ),
    ).toEqual([]);
    expect(worktreeRemovalRefusal(status({}))).toBeNull();
  });

  it("refuses the main checkout before anything else", () => {
    expect(
      worktreeRemovalRefusals(status({ main: true, modified: 3 })),
    ).toEqual([mainWorktreeRefusal]);
  });

  it("names every reason, in the order to act on them", () => {
    expect(
      worktreeRemovalRefusals(
        status({
          modified: 1,
          untracked: 2,
          unpushedCommits: 3,
          lock: "",
          processesInside: [
            {
              pid: 1172,
              command: "-zsh",
              startedAt: "2026-11-18T09:43:40.000Z",
              launchedBy: "iTerm",
            },
          ],
        }),
      ),
    ).toEqual([
      "1 modified file and 2 untracked files: git would refuse to remove this worktree. Commit or discard them first.",
      "3 commits exist only in this clone, on no remote branch and in no pull request. Push them first.",
      "git holds this worktree locked, usually by a Claude Code process still running in it. Exit it first.",
      "1 process runs inside this worktree (a shell, an editor or an agent): removing it would pull the directory out from under them. Exit them first.",
    ]);
  });

  it("names the lock's reason when git has one", () => {
    expect(worktreeRemovalRefusal(status({ lock: "claude session" }))).toBe(
      "git holds this worktree locked (claude session), usually by a Claude Code process still running in it. Exit it first.",
    );
  });
});

describe("withDiscardedFiles", () => {
  const files: UncommittedFile[] = [
    { path: "a.ts", kind: "modified", fingerprint: "a1" },
    { path: "b.ts", kind: "untracked", fingerprint: "b1" },
  ];
  const dirty = status({ modified: 1, untracked: 1, uncommittedFiles: files });

  it("lifts the dirty refusal once every file is approved, and no other one", () => {
    expect(worktreeRemovalRefusals(withDiscardedFiles(dirty, files))).toEqual(
      [],
    );
    expect(
      worktreeRemovalRefusals(
        withDiscardedFiles({ ...dirty, unpushedCommits: 1 }, files),
      ),
    ).toEqual([
      "1 commit exists only in this clone, on no remote branch and in no pull request. Push them first.",
    ]);
  });

  it("stays dirty with a file not approved, or approved in another version", () => {
    expect(withDiscardedFiles(dirty, files.slice(0, 1))).toBe(dirty);
    expect(
      withDiscardedFiles(
        dirty,
        files.map((file) => ({ ...file, fingerprint: "old" })),
      ),
    ).toBe(dirty);
  });

  it("stays dirty when the files are too many to be listed", () => {
    const many = status({ modified: 30, uncommittedFiles: null });
    expect(withDiscardedFiles(many, files)).toBe(many);
  });
});
