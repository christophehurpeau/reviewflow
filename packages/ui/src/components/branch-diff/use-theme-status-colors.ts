import { useCurrentMode } from "alouette";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import type { DiffTheme } from "./diff-themes.ts";
import type { StatusColors } from "./theme-status-colors.ts";

const accentColors: StatusColors = {};

interface ReadColors {
  key: string;
  colors: StatusColors;
}

/**
 * The colors of a file's git state in the diff's theme, for the tree beside
 * it. Empty until the theme resolves, when it cannot, and on native, which has
 * no highlighted diff: alouette's accents stand in. The themes are pierre's, loaded
 * lazily as the diff viewer is.
 */
export const useThemeStatusColors = (theme: DiffTheme): StatusColors => {
  const mode = useCurrentMode();
  const key = `${theme} ${mode}`;
  const [read, setRead] = useState<ReadColors | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return undefined;
    let current = true;
    import("./theme-status-colors.ts")
      .then(({ readThemeStatusColors }) => readThemeStatusColors(theme, mode))
      .then(
        (colors) => {
          if (current) setRead({ key, colors });
        },
        () => {
          if (current) setRead({ key, colors: accentColors });
        },
      );
    return () => {
      current = false;
    };
  }, [theme, mode, key]);
  return read?.key === key ? read.colors : accentColors;
};
