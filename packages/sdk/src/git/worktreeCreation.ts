import { existsSync, realpathSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { WorktreeCreationResult } from "../checkout/worktreeCreation.ts";
import {
  branchWorktreeFolder,
  pullRequestWorktreeFolder,
  worktreesFolder,
} from "../checkout/worktreeCreation.ts";
import { listWorktrees } from "./checkoutBranches.ts";
import { failureOutputOf } from "./failureOutput.ts";
import { git, gitOrNull } from "./run.ts";

export type WorktreeSource =
  | { kind: "branch"; name: string }
  /** a pull request's branch on origin, with no local branch yet */
  | { kind: "originBranch"; name: string }
  | { kind: "fork"; number: number };

export interface CreateWorktreeParams {
  /** the main checkout */
  cwd: string;
  source: WorktreeSource;
}

const hasLocalBranch = async (cwd: string, name: string): Promise<boolean> =>
  (await gitOrNull(cwd, [
    "show-ref",
    "--verify",
    "--quiet",
    `refs/heads/${name}`,
  ])) !== null;

/** In the repository's own `info/exclude`, so the main checkout does not list its worktrees as untracked files. */
const ignoreWorktreesFolder = async (cwd: string): Promise<void> => {
  const ignored = await gitOrNull(cwd, [
    "check-ignore",
    "--quiet",
    `${worktreesFolder}/any`,
  ]);
  if (ignored !== null) return;
  const excludePath = await git(cwd, [
    "rev-parse",
    "--git-path",
    "info/exclude",
  ]);
  const exclude = resolve(cwd, excludePath.trim());
  await mkdir(dirname(exclude), { recursive: true });
  await appendFile(exclude, `\n/${worktreesFolder}/\n`);
};

interface PreparedWorktree {
  folder: string;
  branch: string | null;
  options: string[];
  commitish: string;
}

const prepareOriginBranch = async (
  cwd: string,
  name: string,
): Promise<PreparedWorktree> => {
  if (await hasLocalBranch(cwd, name)) {
    throw new Error(
      `there is already a local branch ${name}: create the worktree from it`,
    );
  }
  const remoteRef = `refs/remotes/origin/${name}`;
  await git(
    cwd,
    [
      "fetch",
      "--quiet",
      "--no-tags",
      "origin",
      `+refs/heads/${name}:${remoteRef}`,
    ],
    { network: true },
  );
  return {
    folder: branchWorktreeFolder(name),
    branch: name,
    options: ["--track", "-b", name],
    commitish: remoteRef,
  };
};

const prepareFork = async (
  cwd: string,
  number: number,
): Promise<PreparedWorktree> => {
  const ref = `refs/pull/${String(number)}/head`;
  const listed = await git(cwd, ["ls-remote", "origin", ref], {
    network: true,
  });
  const sha = listed.split("\t")[0]?.trim() ?? "";
  if (sha === "") throw new Error(`origin has no ${ref}`);
  await git(
    cwd,
    ["fetch", "--quiet", "--no-tags", "--no-write-fetch-head", "origin", sha],
    { network: true },
  );
  return {
    folder: pullRequestWorktreeFolder(number),
    branch: null,
    options: ["--detach"],
    commitish: sha,
  };
};

const prepare = async (
  cwd: string,
  source: WorktreeSource,
): Promise<PreparedWorktree> => {
  if (source.kind === "fork") return prepareFork(cwd, source.number);
  if (source.kind === "originBranch") {
    return prepareOriginBranch(cwd, source.name);
  }
  if (!(await hasLocalBranch(cwd, source.name))) {
    throw new Error(`there is no local branch ${source.name}`);
  }
  return {
    folder: branchWorktreeFolder(source.name),
    branch: source.name,
    options: [],
    commitish: source.name,
  };
};

/** Git's own spelling of the path, which the other reads compare against; null when it has no such worktree. */
const listedPathOf = async (
  cwd: string,
  path: string,
): Promise<string | null> => {
  if (!existsSync(path)) return null;
  const real = realpathSync.native(path);
  const worktrees = await listWorktrees(cwd);
  const listed = worktrees.find(
    (worktree) =>
      !worktree.prunable && realpathSync.native(worktree.path) === real,
  );
  return listed?.path ?? null;
};

/**
 * `git worktree add` under `.claude/worktrees`. The repository's
 * `post-checkout` hook runs, with no time limit: it is where one installs the
 * dependencies of a new worktree. Never for a fork, whose code it would run.
 */
export const createWorktree = async ({
  cwd,
  source,
}: CreateWorktreeParams): Promise<WorktreeCreationResult> => {
  const { folder, branch, options, commitish } = await prepare(cwd, source);
  const path = join(cwd, folder);
  if (existsSync(path)) throw new Error(`${path} already exists`);
  await ignoreWorktreesFolder(cwd);

  const hooksSkipped = source.kind === "fork";
  let setupError: string | null = null;
  try {
    await git(
      cwd,
      [
        ...(hooksSkipped ? ["-c", "core.hooksPath=/dev/null"] : []),
        "worktree",
        "add",
        "--quiet",
        ...options,
        "--",
        path,
        commitish,
      ],
      { uninterruptible: true },
    );
  } catch (error) {
    // git exits with the hook's status, the worktree being complete by then
    if ((await listedPathOf(cwd, path)) === null) throw error;
    setupError = failureOutputOf(error);
  }
  return {
    path: (await listedPathOf(cwd, path)) ?? path,
    branch,
    setupError,
    hooksSkipped,
  };
};
