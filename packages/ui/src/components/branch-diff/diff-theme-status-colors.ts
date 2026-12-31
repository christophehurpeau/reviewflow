import { getResolvedOrResolveTheme } from "@pierre/diffs";
import { normalizeThemeColors } from "@pierre/theming/color";
import type { DiffTheme } from "@reviewflow/sdk";
import type { FileTreeProps } from "alouette-file-tree";
import { diffThemeNames } from "./diff-themes.ts";

export type StatusColors = NonNullable<FileTreeProps["statusColors"]>;

/** The git colors `theme` has, as the diff's file headers take them. */
export const readDiffThemeStatusColors = async (
  theme: DiffTheme,
  mode: "dark" | "light",
): Promise<StatusColors> => {
  const { colors = {} } = normalizeThemeColors(
    await getResolvedOrResolveTheme(diffThemeNames(theme)[mode]),
  );
  const added = colors["gitDecoration.addedResourceForeground"];
  const modified = colors["gitDecoration.modifiedResourceForeground"];
  const deleted = colors["gitDecoration.deletedResourceForeground"];
  const untracked =
    colors["gitDecoration.untrackedResourceForeground"] ?? added;
  return {
    ...(added === undefined ? {} : { added }),
    ...(modified === undefined ? {} : { modified }),
    ...(deleted === undefined ? {} : { deleted }),
    ...(untracked === undefined ? {} : { untracked }),
  };
};
