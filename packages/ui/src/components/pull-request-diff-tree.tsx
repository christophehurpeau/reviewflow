import type { DiffTheme } from "@reviewflow/sdk";
import type { ReactNode } from "react";
import { useMemo } from "react";
import type { DiffTreeFile } from "./pull-request-diff-tree-files.ts";
import {
  treeDecorationsOf,
  treeStatusesOf,
} from "./pull-request-diff-tree-files.ts";
import { ThemedFileTree } from "./themed-file-tree.tsx";

const noViewedPaths: readonly string[] = [];

export interface PullRequestDiffTreeProps {
  files: readonly DiffTreeFile[];
  viewedPaths?: readonly string[];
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

/**
 * The range's files by folder, in alouette's `FileTree`: searchable, each
 * file's git status on its row, with its viewed mark, its line counts or that
 * the diff leaves it out.
 *
 * Fills its parent, which needs a bounded height: only the rows in view are
 * rendered.
 */
export function PullRequestDiffTree({
  files,
  viewedPaths = noViewedPaths,
  theme,
  onFilePress,
  selectedPath,
}: PullRequestDiffTreeProps): ReactNode {
  const paths = useMemo(() => files.map(({ path }) => path), [files]);
  const statuses = useMemo(() => treeStatusesOf(files), [files]);
  const decorations = useMemo(
    () => treeDecorationsOf(files, viewedPaths),
    [files, viewedPaths],
  );
  return (
    <ThemedFileTree
      paths={paths}
      statuses={statuses}
      decorations={decorations}
      theme={theme}
      selectedPath={selectedPath}
      onSelect={onFilePress}
    />
  );
}
