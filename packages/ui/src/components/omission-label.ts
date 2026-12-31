import type { DiffOmittedReason } from "@reviewflow/sdk";

export const omissionLabel = (reason: DiffOmittedReason): string => {
  if (reason === "binary") return "binary";
  if (reason === "tooLarge") return "too large";
  if (reason === "whitespace") return "only whitespace changed";
  return "over the diff budget";
};

/** What a screen reader hears of a file listed though the diff leaves it out. */
export const leftOutLabel = (reason: DiffOmittedReason): string =>
  `Not in the diff: ${omissionLabel(reason)}`;
