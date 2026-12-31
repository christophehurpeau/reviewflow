import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type {
  CheckoutWorktree,
  WorktreeLockSession,
} from "../checkout/overview.ts";
import type { ProcessRow } from "./processTable.ts";
import { readProcessTable } from "./processTable.ts";
import { toIsoDate } from "./toIsoDate.ts";

export interface LockReason {
  name: string;
  pid: number;
  /** when that process started, epoch ms, in each time zone the reason may be written in; empty without one */
  startedAt: number[];
}

/** `claude session <name> (pid 90171 start Thu Dec 31 19:51:15 2026)`, as Claude Code writes it. */
const claudeReason =
  /^claude \w+ (?<name>.+) \(pid (?<pid>\d+)(?: start (?<start>[^)]+))?\)$/;

/** Null for a lock Claude Code did not set. */
export const parseClaudeLockReason = (reason: string): LockReason | null => {
  const groups = claudeReason.exec(reason.trim())?.groups;
  if (groups?.name === undefined) return null;
  const { name, pid, start } = groups;
  return {
    name,
    pid: Number(pid),
    // written in UTC by the versions seen, with nothing saying so
    startedAt:
      start === undefined
        ? []
        : [Date.parse(`${start} UTC`), Date.parse(start)].filter(
            (date) => !Number.isNaN(date),
          ),
  };
};

/** `ps` gives an elapsed time to the second. */
const startToleranceMs = 5000;

/** A pid is reused once its process ended: the start tells the two apart. */
export const isLockProcessRunning = (
  { pid, startedAt }: LockReason,
  processes: ReadonlyMap<number, ProcessRow>,
  now: number,
): boolean => {
  const row = processes.get(pid);
  if (row === undefined) return false;
  const rowStartedAt = now - row.elapsedSeconds * 1000;
  return (
    startedAt.length === 0 ||
    startedAt.some(
      (start) => Math.abs(start - rowStartedAt) <= startToleranceMs,
    )
  );
};

/** From the `locked` file git keeps in the worktree's own directory, which its `.git` file names. */
const readLockedAt = async (
  worktree: string,
): Promise<WorktreeLockSession["lockedAt"]> => {
  try {
    const link = await readFile(join(worktree, ".git"), "utf8");
    const directory = link.replace(/^gitdir: /, "").trim();
    const { mtime } = await stat(join(directory, "locked"));
    return toIsoDate(mtime.toISOString());
  } catch {
    return null;
  }
};

/** Names the Claude Code session holding each lock. One `ps`, and only when there is such a lock. */
export const withLockSessions = async (
  worktrees: CheckoutWorktree[],
): Promise<CheckoutWorktree[]> => {
  const reasons = worktrees.map(({ lock }) =>
    lock === null ? null : parseClaudeLockReason(lock),
  );
  if (reasons.every((reason) => reason === null)) return worktrees;
  const processes = await readProcessTable();
  const now = Date.now();
  return Promise.all(
    worktrees.map(async (worktree, index) => {
      const reason = reasons[index] ?? null;
      if (reason === null) return worktree;
      return {
        ...worktree,
        lockSession: {
          name: reason.name,
          lockedAt: await readLockedAt(worktree.path),
          running:
            processes === null
              ? null
              : isLockProcessRunning(reason, processes, now),
        },
      };
    }),
  );
};
