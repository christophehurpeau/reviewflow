import type { PrSize } from "./StatsService.ts";

/** smallest first */
export const prSizes: readonly PrSize[] = ["small", "medium", "large"];

/** the most lines, added and deleted, of a size; a larger pull request is `large` */
export const prSizeMaxLines = { small: 100, medium: 500 } as const;

export const toPrSize = (changedLines: number): PrSize => {
  if (changedLines <= prSizeMaxLines.small) return "small";
  return changedLines <= prSizeMaxLines.medium ? "medium" : "large";
};

export const prSizeLabels: Record<PrSize, string> = {
  small: `Up to ${prSizeMaxLines.small} lines`,
  medium: `${prSizeMaxLines.small + 1} to ${prSizeMaxLines.medium} lines`,
  large: `Over ${prSizeMaxLines.medium} lines`,
};
