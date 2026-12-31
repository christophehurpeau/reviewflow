import { getResolvedOrResolveTheme } from "@pierre/diffs";
import type { FileTreeStatus } from "alouette-file-tree";
import type { DiffTheme } from "./diff-themes.ts";
import { diffThemeNames } from "./diff-themes.ts";

export type StatusColors = Partial<Record<FileTreeStatus, string>>;

/** The git colors of a highlighting theme, those the diff's file headers take. */
export const readThemeStatusColors = async (
  theme: DiffTheme,
  mode: "dark" | "light",
): Promise<StatusColors> => {
  const { colors = {} } = await getResolvedOrResolveTheme(
    diffThemeNames(theme)[mode],
  );
  const added = colors["gitDecoration.addedResourceForeground"];
  const modified = colors["gitDecoration.modifiedResourceForeground"];
  const deleted = colors["gitDecoration.deletedResourceForeground"];
  return {
    ...(added && { added }),
    ...(modified && { modified }),
    ...(deleted && { deleted }),
  };
};
