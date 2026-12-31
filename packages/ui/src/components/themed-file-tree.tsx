import type { DiffTheme } from "@reviewflow/sdk";
import { DensityScope } from "alouette";
import type { FileTreeProps } from "alouette-file-tree";
import { FileTree } from "alouette-file-tree";
import type { ReactNode } from "react";
import { Platform } from "react-native";
import { useDiffThemeStatusColors } from "./branch-diff/use-diff-theme-status-colors.ts";

export type ThemedFileTreeProps = Omit<
  FileTreeProps,
  "aria-label" | "aria-labelledby" | "statusColors"
> & {
  /** the diff's highlighting theme, whose git colors the statuses take */
  theme: DiffTheme;
};

/**
 * alouette's file tree as a side column beside a diff or an editor: tight rows
 * where a mouse drives it, and the git colors of the diff's theme.
 */
export function ThemedFileTree({
  theme,
  ...props
}: ThemedFileTreeProps): ReactNode {
  const statusColors = useDiffThemeStatusColors(theme);
  return (
    <DensityScope density={Platform.OS === "web" ? "compact" : "comfortable"}>
      <FileTree {...props} aria-label="Files" statusColors={statusColors} />
    </DensityScope>
  );
}
