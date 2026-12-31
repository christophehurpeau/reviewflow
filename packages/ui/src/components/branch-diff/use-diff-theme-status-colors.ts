import type { DiffTheme } from "@reviewflow/sdk";
import { useCurrentMode } from "alouette";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type { StatusColors } from "./diff-theme-status-colors.ts";

interface ResolvedStatusColors {
  key: string;
  colors: StatusColors;
}

/**
 * The colors of a file tree's git states in the theme of the diff beside it.
 * Undefined, for alouette's own, until the theme resolves, when it cannot, and
 * outside the web, which shows no tree beside a diff. The module reading them
 * imports `@pierre/diffs`: it is loaded here, out of the main bundle.
 */
export const useDiffThemeStatusColors = (
  theme: DiffTheme,
): StatusColors | undefined => {
  const mode = useCurrentMode();
  const key = `${theme} ${mode}`;
  const [resolved, setResolved] = useState<ResolvedStatusColors | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return undefined;
    let current = true;
    import("./diff-theme-status-colors.ts")
      .then(({ readDiffThemeStatusColors }) =>
        readDiffThemeStatusColors(theme, mode),
      )
      .then(
        (colors) => {
          if (current) setResolved({ key, colors });
        },
        () => undefined,
      );
    return () => {
      current = false;
    };
  }, [theme, mode, key]);
  return resolved?.key === key ? resolved.colors : undefined;
};
