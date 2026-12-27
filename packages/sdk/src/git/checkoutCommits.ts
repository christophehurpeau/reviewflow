import { groupDiffPaths } from "../diff/groupDiffPaths.ts";
import type {
  BranchDiffBase,
  CheckoutCommit,
  CheckoutCommitsResponse,
  CommitDiffResponse,
  DiffWhitespace,
} from "../diff/types.ts";
import {
  readDefaultBranch,
  resolveDiffBase,
  resolveReadHead,
} from "./checkoutBranchDiff.ts";
import { packagesOnDisk } from "./packages.ts";
import type { DiffLimits } from "./readBranchDiff.ts";
import { readBranchDiff } from "./readBranchDiff.ts";
import { git, gitOrNull } from "./run.ts";
import { toIsoDate } from "./toIsoDate.ts";

export const defaultRecentCommits = 30;

/** NUL is the one byte a commit's names and message cannot hold. */
const logFields = ["%H", "%P", "%an", "%cI", "%s", "%b"];
const logFormat = logFields.join("%x00");

interface LoggedCommit {
  sha: string;
  parents: string[];
  author: string;
  committedAt: string;
  headline: string;
  body: string;
}

const parseLog = (output: string): LoggedCommit[] => {
  const fields = output.split("\0");
  return Array.from(
    { length: Math.floor(fields.length / logFields.length) },
    (_, index) => {
      const [
        sha = "",
        parents = "",
        author = "",
        committedAt = "",
        headline = "",
        body = "",
      ] = fields.slice(index * logFields.length);
      return {
        sha,
        parents: parents === "" ? [] : parents.split(" "),
        author,
        committedAt: toIsoDate(committedAt),
        headline,
        body: body.trim(),
      };
    },
  );
};

interface BranchStart {
  base: BranchDiffBase;
  /** the branch's commits among the listed ones: its head has them, the base has not */
  onBranch: Set<string>;
  /** every commit of the branch, listed or not */
  count: number;
}

interface BranchStartParams {
  cwd: string;
  baseName: string | undefined;
  limit: number;
  head: string;
}

/**
 * Null when the base cannot be resolved: nothing is then marked on the branch.
 * The range keeps `git log`'s order, so its first `limit` commits hold every
 * listed one it has.
 */
const readBranchStart = async ({
  cwd,
  baseName,
  limit,
  head,
}: BranchStartParams): Promise<BranchStart | null> => {
  const name = baseName ?? (await readDefaultBranch(cwd)) ?? "main";
  try {
    const { base, mergeBase } = await resolveDiffBase(cwd, name, head);
    const range = `${mergeBase}..${head}`;
    const [listed, count] = await Promise.all([
      git(cwd, ["rev-list", `--max-count=${String(limit)}`, range]),
      git(cwd, ["rev-list", "--count", range]),
    ]);
    return {
      base,
      onBranch: new Set(listed.split("\n").filter((sha) => sha !== "")),
      count: Number(count.trim()),
    };
  } catch {
    return null;
  }
};

/**
 * The commits among the head's last `limit` that no remote-tracking ref
 * reaches: `--not --remotes` keeps rev-list's order, so the ones in the log are
 * all in its first `limit`. Null when the checkout has no remote, where every
 * commit would read as not pushed.
 */
const readUnpushed = async (
  cwd: string,
  limit: number,
  head: string,
): Promise<Set<string> | null> => {
  const remotes = await git(cwd, ["remote"]);
  if (remotes.trim() === "") return null;
  const listed = await gitOrNull(cwd, [
    "rev-list",
    `--max-count=${String(limit)}`,
    head,
    "--not",
    "--remotes",
  ]);
  return new Set((listed ?? "").split("\n").filter((sha) => sha !== ""));
};

export interface RecentCommitsParams {
  cwd: string;
  /** `defaultRecentCommits` unless set */
  limit?: number;
  /** absent: the branch `origin/HEAD` names, else `main` */
  baseName?: string;
  /** a local branch to read instead of HEAD */
  branch?: string;
}

/**
 * The last commits of HEAD, or of `branch`, newest first, each marked when the
 * branch carries it since it left its base, and when it is pushed. A
 * repository without a commit has none.
 */
export const readRecentCommits = async ({
  cwd,
  limit = defaultRecentCommits,
  baseName,
  branch: branchName,
}: RecentCommitsParams): Promise<CheckoutCommitsResponse> => {
  const head = await resolveReadHead(cwd, branchName);
  const [start, unpushed, log] = await Promise.all([
    readBranchStart({ cwd, baseName, limit, head: head.ref }),
    readUnpushed(cwd, limit, head.ref),
    gitOrNull(cwd, [
      "log",
      "--no-color",
      `--max-count=${String(limit)}`,
      "-z",
      `--format=${logFormat}`,
      head.ref,
    ]),
  ]);
  const { branch } = head;
  const commits = parseLog(log ?? "").map((commit): CheckoutCommit => ({
    oid: commit.sha,
    parentOid: commit.parents[0] ?? null,
    merge: commit.parents.length > 1,
    headline: commit.headline,
    body: commit.body,
    author: { login: commit.author, avatarUrl: null },
    committedAt: commit.committedAt,
    onBranch: start?.onBranch.has(commit.sha) ?? false,
    pushed: unpushed === null ? null : !unpushed.has(commit.sha),
  }));
  return {
    branch,
    base: start?.base ?? null,
    onBranchCount: start?.count ?? null,
    commits,
  };
};

/** The empty tree, in whichever object format the repository uses. */
const emptyTree = async (cwd: string): Promise<string> => {
  const tree = await git(cwd, ["hash-object", "-t", "tree", "/dev/null"]);
  return tree.trim();
};

export interface CommitDiffParams {
  cwd: string;
  sha: string;
  whitespace?: DiffWhitespace;
  limits?: DiffLimits;
}

/**
 * One commit against its first parent, a merge included (its diff then
 * carries what was merged in); a root commit against the empty tree.
 */
export const readCommitDiff = async ({
  cwd,
  sha,
  whitespace = "show",
  limits,
}: CommitDiffParams): Promise<CommitDiffResponse> => {
  const listed = await git(cwd, [
    "rev-list",
    "--parents",
    "--max-count=1",
    `${sha}^{commit}`,
  ]);
  const [commit = sha, parentSha = null] = listed.trim().split(" ");
  const { paths, patch, omitted } = await readBranchDiff({
    cwd,
    mergeBase: parentSha ?? (await emptyTree(cwd)),
    head: commit,
    scope: "committed",
    whitespace,
    limits,
  });
  return {
    sha: commit,
    parentSha,
    whitespace,
    patch,
    omitted,
    groups: groupDiffPaths(packagesOnDisk(cwd), paths),
  };
};
