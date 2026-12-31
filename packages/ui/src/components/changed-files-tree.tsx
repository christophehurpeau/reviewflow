import type { ReactNode } from "react";
import { useDiffSettings } from "./branch-diff/use-diff-settings.tsx";
import type { DiffTreeFile } from "./pull-request-diff-tree-files.ts";
import { PullRequestDiffTree } from "./pull-request-diff-tree.tsx";

export interface ChangedFilesTreeProps {
  /** one diff's files, `changedFilesOf(diff)`: one tree per scope */
  files: readonly DiffTreeFile[];
  /** the file shown elsewhere, selected in the tree; null: none */
  selectedPath: string | null;
  /**
   * a file was pressed; a left out one too, which the diff has no patch of.
   * Not called for `selectedPath`, already shown.
   */
  onSelect: (path: string) => void;
}

/**
 * The files one diff changed, for a host that shows the selected file's diff
 * elsewhere (`DiffViewer`'s `path`): the pull request's file tree, each row
 * with its git status and line counts (`+12 −3`), in the diff theme's git
 * colors on the web. Outside the web, a searchable flat list of the same files.
 *
 * It fills its parent, width and height: the parent gives it a bounded height,
 * which it needs to virtualize. It reacts to no key outside itself, so a
 * terminal beside it keeps every shortcut. The theme comes from
 * `DiffSettingsProvider`; an empty `files` shows an empty tree, saying that
 * nothing changed is the host's.
 */
export function ChangedFilesTree({
  files,
  selectedPath,
  onSelect,
}: ChangedFilesTreeProps): ReactNode {
  const { theme } = useDiffSettings();
  return (
    <PullRequestDiffTree
      files={files}
      theme={theme}
      selectedPath={selectedPath}
      onFilePress={onSelect}
    />
  );
}
