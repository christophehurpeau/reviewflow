import { IndeterminateCircularProgress, View } from "alouette";
import type { ReactNode } from "react";
import { Suspense, lazy } from "react";
import { Platform } from "react-native";
import { useDiffSettings } from "./branch-diff/use-diff-settings.tsx";
import { ChangedFilesList } from "./changed-files-list.tsx";
import type { DiffTreeFile } from "./pull-request-diff-tree-files.ts";

const PullRequestDiffTree = lazy(() => import("./pull-request-diff-tree.tsx"));

/** the tree renders DOM in a shadow root */
const treeAvailable = Platform.OS === "web";

const noViewedPaths: readonly string[] = [];

export interface ChangedFilesTreeProps {
  /** one diff's files, `changedFilesOf(diff)`: one tree per scope */
  files: readonly DiffTreeFile[];
  /** the file shown elsewhere, selected in the tree; null: none */
  selectedPath: string | null;
  /** a file was pressed; a left out one too, which the diff has no patch of */
  onSelect: (path: string) => void;
}

function Loading(): ReactNode {
  return (
    <View className="items-center py-m">
      <IndeterminateCircularProgress loading expectedDurationMs={100} />
    </View>
  );
}

/**
 * The files one diff changed, for a host that shows the selected file's diff
 * elsewhere (`DiffViewer`'s `path`). On the web, the pull request's file tree:
 * by folder, searchable, virtualized, each row with its git status and line
 * counts (`+12 −3`) in the diff theme's git colors, loaded lazily. Elsewhere a
 * plain list of the same rows.
 *
 * It fills its parent, width and height: the parent gives it a bounded height,
 * which the web tree needs to virtualize. It reacts to no key outside itself,
 * so a terminal beside it keeps every shortcut. The theme comes from
 * `DiffSettingsProvider`; an empty `files` shows an empty tree, saying that
 * nothing changed is the host's.
 */
export function ChangedFilesTree({
  files,
  selectedPath,
  onSelect,
}: ChangedFilesTreeProps): ReactNode {
  const { theme } = useDiffSettings();
  if (!treeAvailable) {
    return (
      <ChangedFilesList
        files={files}
        selectedPath={selectedPath}
        onSelect={onSelect}
      />
    );
  }
  return (
    <View className="min-h-0 min-w-0 flex-1">
      <Suspense fallback={<Loading />}>
        <PullRequestDiffTree
          files={files}
          viewedPaths={noViewedPaths}
          theme={theme}
          selectedPath={selectedPath}
          onFilePress={onSelect}
        />
      </Suspense>
    </View>
  );
}
