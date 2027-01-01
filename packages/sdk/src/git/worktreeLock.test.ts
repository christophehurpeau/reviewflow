import { join } from "node:path";
import { pid } from "node:process";
import { afterEach, describe, expect, it } from "vitest";
import { readBranches } from "./checkoutBranches.ts";
import type { GitRepoFixture } from "./test/gitRepo.ts";
import { createGitRepo } from "./test/gitRepo.ts";
import { isLockProcessRunning, parseClaudeLockReason } from "./worktreeLock.ts";

const reason =
  "claude session faster-tests (pid 90171 start Thu Dec 31 19:51:15 2026)";
const startedAt = Date.UTC(2026, 11, 31, 19, 51, 15);

describe("parseClaudeLockReason", () => {
  it("reads the session, its process and when it started", () => {
    const parsed = parseClaudeLockReason(reason);
    expect(parsed).toMatchObject({ name: "faster-tests", pid: 90_171 });
    expect(parsed?.startedAt).toContain(startedAt);
  });

  it("does without a start, and takes a name holding a parenthesis", () => {
    expect(parseClaudeLockReason("claude agent fix (again) (pid 12)")).toEqual({
      name: "fix (again)",
      pid: 12,
      startedAt: [],
    });
  });

  it.each(["", "on a removable disk", "claude was here"])(
    "is null for %j, which Claude Code did not write",
    (other) => {
      expect(parseClaudeLockReason(other)).toBeNull();
    },
  );
});

describe("isLockProcessRunning", () => {
  const parsed = parseClaudeLockReason(reason);
  if (parsed === null) throw new Error("not parsed");
  const now = startedAt + 60_000;
  const tableWith = (processId: number, elapsedSeconds: number) =>
    new Map([
      [processId, { parentPid: 1, elapsedSeconds, executable: "claude" }],
    ]);

  it("is true for the process that set the lock", () => {
    expect(isLockProcessRunning(parsed, tableWith(90_171, 60), now)).toBe(true);
  });

  it("is false once it ended, its pid reused or not", () => {
    expect(isLockProcessRunning(parsed, tableWith(1234, 60), now)).toBe(false);
    expect(isLockProcessRunning(parsed, tableWith(90_171, 20), now)).toBe(
      false,
    );
  });
});

describe("readBranches", () => {
  let repo: GitRepoFixture | undefined;

  afterEach(() => {
    repo?.remove();
    repo = undefined;
  });

  it("names the session of a Claude Code lock, and leaves another lock its reason", async () => {
    const fixture = createGitRepo();
    repo = fixture;
    const lock = (name: string, lockReason: string): void => {
      const path = join(fixture.path, "..", name);
      fixture.git(["worktree", "add", "--quiet", "-b", name, path]);
      fixture.git(["worktree", "lock", "--reason", lockReason, path]);
    };
    lock("open", `claude session open (pid ${String(pid)})`);
    lock("ended", "claude session ended (pid 1 start Thu Jan 1 00:00:00 2015)");
    lock("disk", "on a removable disk");

    const { worktrees } = await readBranches({ cwd: fixture.path });
    const sessionOf = (name: string) =>
      worktrees.find(({ branch }) => branch === name)?.lockSession;

    // Windows has no `ps`: whether the process runs is unknown
    const knows = process.platform !== "win32";
    expect(sessionOf("open")).toEqual({
      name: "open",
      lockedAt: expect.any(String),
      running: knows ? true : null,
    });
    expect(sessionOf("ended")).toMatchObject({
      running: knows ? false : null,
    });
    expect(sessionOf("disk")).toBeUndefined();
  });
});
