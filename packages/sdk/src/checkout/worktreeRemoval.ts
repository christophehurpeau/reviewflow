import type { BranchPullRequestHead } from "./overview.ts";

/**
 * What removing a worktree would lose, and the refusals a surface and the
 * server both ask before anything is deleted. Browser-safe: the reads and the
 * removal itself are `@reviewflow/sdk/git`'s.
 *
 * **Refuse, never force.** An auto-remove that eats one uncommitted file loses
 * trust for good, so nothing here passes `--force` or `-D`: a dirty worktree, a
 * commit no remote holds, a lock or a process inside is refused with what to
 * do, and git stays the last guard for a file written in between.
 *
 * The one way past a dirty worktree is to name its files: a reader who approved
 * every uncommitted file, one by one, has them discarded before the removal,
 * each only while it is still as it was listed (`withDiscardedFiles`).
 */

/**
 * From this many uncommitted files on, none is listed: approving them one by
 * one would no longer be reading them.
 */
export const uncommittedFilesLimit = 20;

/** A file as it was when listed: approving it approves losing this version of it, no later one. */
export interface UncommittedFile {
  /** relative to the worktree */
  path: string;
  /** `modified` is any change to a tracked file or to the index, a deletion included */
  kind: "modified" | "untracked";
  /** opaque; differs once the file or its index entry is written again */
  fingerprint: string;
}

export interface WorktreeRemovalStatus {
  /** the worktree, absolute */
  path: string;
  /** the main checkout holds the repository's `.git`: it is never removed */
  main: boolean;
  /** null on a detached HEAD: there is no branch to offer deleting */
  branch: string | null;
  /** tracked files with changes; `git worktree remove` refuses while either is non-zero */
  modified: number;
  untracked: number;
  /**
   * Those files, by path, the ones of an untracked directory included; empty
   * when there is none. Null when they cannot be discarded one by one:
   * `uncommittedFilesLimit` of them or more, or one that is a directory (a
   * nested repository, a submodule).
   */
  uncommittedFiles: UncommittedFile[] | null;
  /**
   * Commits on HEAD that exist only in this clone: reachable from no
   * remote-tracking ref and from no kept sha (a pull request head, which GitHub
   * keeps after the head branch is deleted). git has no guard of its own here.
   */
  unpushedCommits: number;
  /** why git holds it locked, `""` without a reason; null when it is not locked */
  lock: string | null;
  /**
   * Processes whose working directory is inside: a shell, an editor, an agent
   * that would lose the ground under it. Null when it cannot be told (no
   * `lsof`), which refuses nothing.
   */
  processesInside: ProcessInside[] | null;
  /**
   * Ignored paths, relative to the worktree, not symlinks, that the main
   * checkout does not have: `git worktree remove` deletes them without asking
   * and nothing else holds a copy. A warning, not a refusal: an ignored file is
   * usually ignored because it is disposable. Directories and files first,
   * then the regenerable directories, each group by path.
   */
  localOnlyIgnored: LocalOnlyIgnored[];
}

/** Named so the reader can tell which window or tab to close. */
export interface ProcessInside {
  pid: number;
  /** its command line; the bare process name when the process table could not be read */
  command: string;
  /** ISO, to the second; null when the process table could not be read */
  startedAt: string | null;
  /**
   * The application it was started from, read up its parent chain: the first
   * ancestor run from a macOS `.app` bundle ("iTerm", "Visual Studio Code"),
   * else the root of its tree ("tmux" for a detached session's shell). Null
   * when its parent is the init process, or unknown.
   */
  launchedBy: string | null;
}

export interface LocalOnlyIgnoredFile {
  kind: "file";
  path: string;
}

/** An ignored directory git lists as one entry; the regenerable ones inside are entries of their own, not counted. */
export interface LocalOnlyIgnoredDirectory {
  kind: "directory";
  path: string;
  files: number;
}

/** A directory named like a dependency, cache or build output (`node_modules`, `Pods`…): named, never walked. */
export interface LocalOnlyIgnoredRegenerable {
  kind: "regenerable";
  path: string;
}

export type LocalOnlyIgnored =
  | LocalOnlyIgnoredDirectory
  | LocalOnlyIgnoredFile
  | LocalOnlyIgnoredRegenerable;

const fileCount = (count: number, kind: string): string | null =>
  count === 0 ? null : `${String(count)} ${kind} file${count === 1 ? "" : "s"}`;

export const mainWorktreeRefusal =
  "This is the main checkout, which holds the repository: it is never removed.";

export const dirtyRefusal = ({
  modified,
  untracked,
}: Pick<WorktreeRemovalStatus, "modified" | "untracked">): string | null => {
  const parts = [
    fileCount(modified, "modified"),
    fileCount(untracked, "untracked"),
  ].filter((part) => part !== null);
  if (parts.length === 0) return null;
  return `${parts.join(" and ")}: git would refuse to remove this worktree. Commit or discard them first.`;
};

export const unpushedRefusal = (count: number): string | null => {
  if (count === 0) return null;
  const subject =
    count === 1 ? "1 commit exists" : `${String(count)} commits exist`;
  return `${subject} only in this clone, on no remote branch and in no pull request. Push them first.`;
};

export const lockRefusal = (lock: string | null): string | null => {
  if (lock === null) return null;
  const reason = lock === "" ? "" : ` (${lock})`;
  return `git holds this worktree locked${reason}, usually by a Claude Code process still running in it. Exit it first.`;
};

export const processesRefusal = (count: number | null): string | null => {
  if (count === null || count === 0) return null;
  const subject =
    count === 1 ? "1 process runs" : `${String(count)} processes run`;
  return `${subject} inside this worktree (a shell, an editor or an agent): removing it would pull the directory out from under them. Exit them first.`;
};

export const uncommittedFilesChangedRefusal =
  "The uncommitted files changed since they were listed, so none was discarded. Close this and open it again to read them.";

/** Every one of `files` is approved, in the version it has now. */
export const areFilesApproved = (
  files: readonly UncommittedFile[],
  approved: readonly UncommittedFile[],
): boolean => {
  const fingerprints = new Map(
    approved.map(({ path, fingerprint }) => [path, fingerprint]),
  );
  return files.every(
    ({ path, fingerprint }) => fingerprints.get(path) === fingerprint,
  );
};

/**
 * The status once the approved files are discarded: no longer dirty when every
 * uncommitted file is among them, as it was listed, and unchanged otherwise,
 * since a single file left makes git refuse the removal.
 */
export const withDiscardedFiles = (
  status: WorktreeRemovalStatus,
  approved: readonly UncommittedFile[],
): WorktreeRemovalStatus =>
  status.uncommittedFiles !== null &&
  areFilesApproved(status.uncommittedFiles, approved)
    ? { ...status, modified: 0, untracked: 0, uncommittedFiles: [] }
    : status;

/**
 * Every reason the removal is refused, in the order to act on them; empty when
 * it may go ahead. The server reads the status again and asks the same
 * question before git touches the disk.
 */
export const worktreeRemovalRefusals = (
  status: WorktreeRemovalStatus,
): string[] => {
  if (status.main) return [mainWorktreeRefusal];
  return [
    dirtyRefusal(status),
    unpushedRefusal(status.unpushedCommits),
    lockRefusal(status.lock),
    processesRefusal(status.processesInside?.length ?? null),
  ].filter((refusal) => refusal !== null);
};

/** The first refusal, or null when the removal may go ahead. */
export const worktreeRemovalRefusal = (
  status: WorktreeRemovalStatus,
): string | null => worktreeRemovalRefusals(status)[0] ?? null;

/** What a removal did: the worktree is gone; the branch deletion, asked for or not, may have been refused. */
export interface WorktreeRemovalResult {
  path: string;
  /** the branch `git branch -d` was run on; null when not asked, or on a detached HEAD */
  branch: string | null;
  /** git's refusal to delete the branch (unmerged, usually); the removal stands */
  branchError: string | null;
}

/**
 * `GET /api/repos/worktree-status?repo=<owner/repo>&worktree=<path>` — what
 * removing the worktree would lose, its branch's pull request heads counted as
 * pushed.
 */
export interface WorktreeRemovalStatusResponse {
  status: WorktreeRemovalStatus;
  /** the pull requests of its branch, a reused name's older ones left out; empty on a detached HEAD or when GitHub failed */
  pullRequests: BranchPullRequestHead[];
  /** why GitHub could not be read: its heads then prove nothing, the count errs toward refusing */
  pullRequestsError: string | null;
}

/**
 * `POST /api/repos/worktree-remove?repo=<owner/repo>&worktree=<path>` —
 * answered once git has removed it, or with the first refusal as a 400.
 */
export interface WorktreeRemovalRequest {
  /** run `git branch -d` after the removal; a refusal is reported, never fatal */
  deleteBranch: boolean;
}
