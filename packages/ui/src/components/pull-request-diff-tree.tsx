import type { FileTreeDecoration, FileTreeStatus } from "alouette-file-tree";
import { FileTree } from "alouette-file-tree";
import type { ReactNode } from "react";
import { useMemo } from "react";
import type { DiffTheme } from "./branch-diff/diff-themes.ts";
import { useThemeStatusColors } from "./branch-diff/use-theme-status-colors.ts";
import { omissionLabel } from "./omitted-files.tsx";
import type { DiffTreeFile } from "./pull-request-diff-tree-files.ts";
import { isOmittedFile } from "./pull-request-diff-tree-files.ts";

export interface PullRequestDiffTreeProps {
  files: readonly DiffTreeFile[];
  viewedPaths: readonly string[];
  /** the diff's highlighting theme, whose git colors the statuses take */
  theme: DiffTheme;
  /** brings the file into view in the diff, or shows it */
  onFilePress: (path: string) => void;
  /**
   * Set: the selection is the caller's, the file shown, and stays on it.
   * Absent: a press selects nothing, so pressing the same file again calls
   * `onFilePress` again (a diff scrolled away from it goes back).
   */
  selectedPath?: string | null;
}

const countsOf = ({
  additions,
  deletions,
}: DiffTreeFile): FileTreeDecoration | null =>
  additions == null || deletions == null
    ? null
    : {
        parts: [
          { text: `+${String(additions)}`, status: "added" },
          { text: " " },
          { text: `\u2212${String(deletions)}`, status: "deleted" },
        ],
        label: `${String(additions)} added, ${String(deletions)} removed`,
      };

/** Left out, else viewed, else the line counts when the file carries them. */
const decorationOf = (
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
  return viewed
    ? { parts: [{ text: "viewed" }], label: "Marked viewed" }
    : countsOf(file);
};

/**
 * A diff's files by folder, in alouette's `FileTree`: each with its git status
 * in the diff theme's colors, and what is known of it, left out, viewed or its
 * line counts. A flat list on native.
 *
 * Fills its parent's width and height, which need a bound: only the rows in
 * view are rendered.
 */
export function PullRequestDiffTree({
  files,
  viewedPaths,
  theme,
  onFilePress,
  selectedPath,
}: PullRequestDiffTreeProps): ReactNode {
  const statusColors = useThemeStatusColors(theme);
  const paths = useMemo(() => files.map(({ path }) => path), [files]);
  const statuses = useMemo(
    () =>
      Object.fromEntries(
        files.flatMap(({ path, status }): [string, FileTreeStatus][] =>
          status === null ? [] : [[path, status]],
        ),
      ),
    [files],
  );
  const decorations = useMemo(() => {
    const viewed = new Set(viewedPaths);
    return Object.fromEntries(
      files.flatMap((file): [string, FileTreeDecoration][] => {
        const decoration = decorationOf(file, viewed.has(file.path));
        return decoration === null ? [] : [[file.path, decoration]];
      }),
    );
  }, [files, viewedPaths]);

  return (
    <FileTree
      aria-label="Changed files"
      paths={paths}
      statuses={statuses}
      decorations={decorations}
      statusColors={statusColors}
      selectedPath={selectedPath}
      onSelect={onFilePress}
    />
  );
}
