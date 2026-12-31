import type {
  DiffFileStat,
  DiffFileStatus,
  DiffOmittedReason,
  PullRequestDiffResponse,
} from "@reviewflow/sdk";
import { blockHeaderLines, patchBlocks, pathOfBlock } from "@reviewflow/sdk";
import type { Accent } from "alouette";
import type { FileTreeDecoration, FileTreeProps } from "alouette-file-tree";
import { omissionLabel } from "./omission-label.ts";

export type DiffTreeFileStatus = DiffFileStatus;

/** One row of the changed-files tree. */
export interface DiffTreeFile {
  /** as the patch names it, after any rename */
  path: string;
  /**
   * null when not known: a file the patch leaves out, whose header it does
   * not carry. A file with a null status is left out.
   */
  status: DiffTreeFileStatus | null;
  /** why the patch leaves the file out; absent: it carries it, unless `status` is null */
  omitted?: DiffOmittedReason;
  /** lines added; absent or null: not counted (a binary file) */
  additions?: number | null;
  /** lines removed; absent or null: not counted */
  deletions?: number | null;
}

/** The patch leaves it out: the diff viewer has nothing to show for it. */
const isOmittedFile = ({ status, omitted }: DiffTreeFile): boolean =>
  status === null || omitted !== undefined;

/** The colors `PullRequestDiffTree` gives the statuses when the diff theme has none. */
export const statusAccents: Record<DiffTreeFileStatus, Accent> = {
  added: "success",
  modified: "info",
  renamed: "warning",
  deleted: "danger",
};

export const statusLetters: Record<DiffTreeFileStatus, string> = {
  added: "A",
  modified: "M",
  renamed: "R",
  deleted: "D",
};

const statusOfBlock = (block: string): DiffTreeFileStatus => {
  const lines = blockHeaderLines(block);
  const has = (prefix: string): boolean =>
    lines.some((line) => line.startsWith(prefix));
  if (has("new file mode ")) return "added";
  if (has("deleted file mode ")) return "deleted";
  if (has("rename to ")) return "renamed";
  return "modified";
};

/**
 * Read from the patch's git headers, keyed by the path after any rename. Two
 * blocks of one path are a file replaced by one of another type.
 */
export const fileStatusesOf = (
  patch: string,
): ReadonlyMap<string, DiffTreeFileStatus> => {
  const statuses = new Map<string, DiffTreeFileStatus>();
  for (const block of patchBlocks(patch)) {
    const path = pathOfBlock(block);
    if (path === null) continue;
    statuses.set(path, statuses.has(path) ? "modified" : statusOfBlock(block));
  }
  return statuses;
};

/**
 * Every file of the range: the patch's, with their status, then the omitted
 * ones. A patch file whose header cannot be read counts as modified.
 */
export const diffTreeFilesOf = (
  diff: Pick<PullRequestDiffResponse, "groups" | "omitted" | "patch">,
): DiffTreeFile[] => {
  const statuses = fileStatusesOf(diff.patch);
  return [
    ...diff.groups.flatMap(({ paths }) =>
      paths.map((path) => ({
        path,
        status: statuses.get(path) ?? "modified",
      })),
    ),
    ...diff.omitted.map(({ path }) => ({ path, status: null })),
  ];
};

type ChangedFilesSource = Pick<
  PullRequestDiffResponse,
  "groups" | "omitted" | "patch"
> & {
  /** `CheckoutBranchDiffResponse.files`, absent from other diffs and older servers */
  files?: readonly DiffFileStat[];
};

/**
 * A diff's files as the changed-files tree takes them. From the git stats a
 * checkout's diff carries (`files`): status, line counts and why a file is
 * left out, binary ones included. Without them, from the patch's headers, as
 * `diffTreeFilesOf` reads them: no counts, and no status for a left out file.
 */
export const changedFilesOf = (diff: ChangedFilesSource): DiffTreeFile[] => {
  if (diff.files === undefined) return diffTreeFilesOf(diff);
  const reasons = new Map(
    diff.omitted.map(({ path, reason }) => [path, reason]),
  );
  return diff.files.map(({ path, status, additions, deletions }) => {
    const reason = reasons.get(path);
    return reason === undefined
      ? { path, status, additions, deletions }
      : { path, status, omitted: reason, additions, deletions };
  });
};

/** A file with no status, left out of the patch, has none in the tree either. */
export const treeStatusesOf = (
  files: readonly DiffTreeFile[],
): NonNullable<FileTreeProps["statuses"]> =>
  Object.fromEntries(
    files.flatMap(({ path, status }) =>
      status === null ? [] : [[path, status]],
    ),
  );

const treeDecorationOf = (
  file: DiffTreeFile,
  viewed: boolean,
): FileTreeDecoration | null => {
  if (isOmittedFile(file)) {
    return {
      parts: [{ text: "left out" }],
      label:
        file.omitted === undefined
          ? "Not in the diff: listed above it"
          : `Not in the diff: ${omissionLabel(file.omitted)}`,
    };
  }
  if (viewed) return { parts: [{ text: "viewed" }], label: "Marked viewed" };
  const { additions, deletions } = file;
  if (additions == null || deletions == null) return null;
  return {
    parts: [
      { text: `+${String(additions)}`, status: "added" },
      { text: " " },
      { text: `\u2212${String(deletions)}`, status: "deleted" },
    ],
    label: `${String(additions)} added, ${String(deletions)} removed`,
  };
};

/** What ends a file's row: left out, else viewed, else its line counts when it carries them. */
export const treeDecorationsOf = (
  files: readonly DiffTreeFile[],
  viewedPaths: readonly string[],
): NonNullable<FileTreeProps["decorations"]> => {
  const viewed = new Set(viewedPaths);
  return Object.fromEntries(
    files.flatMap((file) => {
      const decoration = treeDecorationOf(file, viewed.has(file.path));
      return decoration === null ? [] : [[file.path, decoration]];
    }),
  );
};
