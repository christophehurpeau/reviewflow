import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type {
  CommitFilesRequest,
  CommitFilesResponse,
  CommittedFile,
} from "../checkout/commitFiles.ts";
import { readHeadBranch, readHeadSha } from "./checkoutBranchDiff.ts";
import { readFileStamp } from "./fileStamp.ts";
import { git, gitOrNull } from "./run.ts";

const maxReasonLength = 2000;

/** What a refusing hook printed: its end, where the failure is. */
const reasonOf = (error: unknown): string => {
  const cause = error instanceof Error ? error.cause : undefined;
  const output =
    typeof cause === "object" && cause !== null && "stderr" in cause
      ? stripVTControlCharacters(String(cause.stderr)).trim()
      : "";
  if (output !== "") return output.slice(-maxReasonLength);
  return error instanceof Error ? error.message : String(error);
};

/** `:(literal)` rather than `--literal-pathspecs`, which the hooks would inherit through the environment. */
const literal = ({ path }: CommittedFile): string => `:(literal)${path}`;

interface UncommittedPaths {
  all: Set<string>;
  untracked: Set<string>;
}

/** The path is the last field of an entry: after 8 others for a change, 10 for a conflict. */
const pathOfEntry = (entry: string): string | null => {
  const match = /^(?:\? |1(?: \S+){7} |u(?: \S+){9} )(?<path>.+)$/s.exec(entry);
  return match?.groups?.path ?? null;
};

const readUncommittedPaths = async (cwd: string): Promise<UncommittedPaths> => {
  const listing = await git(cwd, [
    "status",
    "--porcelain=v2",
    "-z",
    "--no-renames",
    "--untracked-files=all",
  ]);
  const entries = listing.split("\0");
  const pathsOf = (kept: string[]): Set<string> =>
    new Set(kept.map(pathOfEntry).filter((path) => path !== null));
  return {
    all: pathsOf(entries),
    untracked: pathsOf(entries.filter((entry) => entry.startsWith("? "))),
  };
};

export interface CommitFilesParams extends CommitFilesRequest {
  cwd: string;
}

/**
 * `git commit --only`: the working tree's version of these files, leaving what
 * else is staged as it is. The repository's hooks run, with no time limit. An
 * agent may be writing in the same checkout, so everything the reader saw is
 * compared again first.
 */
export const commitFiles = async ({
  cwd,
  message,
  headSha,
  branch,
  files,
}: CommitFilesParams): Promise<CommitFilesResponse> => {
  if (message.trim() === "") throw new Error("the commit needs a message");
  if (files.length === 0) throw new Error("no file to commit");

  const [currentSha, currentBranch, uncommitted, stamps] = await Promise.all([
    readHeadSha(cwd),
    readHeadBranch(cwd),
    readUncommittedPaths(cwd),
    Promise.all(files.map(({ path }) => readFileStamp(join(cwd, path)))),
  ]);
  if (currentSha !== headSha || currentBranch !== branch) {
    throw new Error(
      `${currentBranch ?? "HEAD"} is at ${currentSha.slice(0, 7)} now: read the changes again before committing`,
    );
  }
  const changed = files.filter(
    ({ path, fingerprint }, index) =>
      stamps[index] !== fingerprint || !uncommitted.all.has(path),
  );
  if (changed.length > 0) {
    throw new Error(
      `changed since you read it: ${changed.map(({ path }) => path).join(", ")}`,
    );
  }

  // `--only` refuses a path git does not know yet
  const added = files.filter(({ path }) => uncommitted.untracked.has(path));
  if (added.length > 0) {
    await git(cwd, ["add", "--intent-to-add", "--", ...added.map(literal)]);
  }
  try {
    await git(
      cwd,
      [
        "commit",
        "--quiet",
        "--only",
        `--message=${message}`,
        "--",
        ...files.map(literal),
      ],
      { uninterruptible: true },
    );
  } catch (error) {
    if (added.length > 0) {
      await gitOrNull(cwd, ["reset", "--quiet", "--", ...added.map(literal)]);
    }
    throw new Error(reasonOf(error), { cause: error });
  }
  return { sha: await readHeadSha(cwd) };
};
