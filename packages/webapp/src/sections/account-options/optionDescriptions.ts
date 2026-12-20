import { createAccountOptionsDocs } from "@reviewflow/modules";
import { reviewflowName } from "#/reviewflowName.ts";

/** the labels and descriptions of the options, shared with their docs */
export const optionDocs = createAccountOptionsDocs(reviewflowName);

export const savesBlockedText = (reason: string): string =>
  `Saves are blocked: the repository's reviewflow.json diverged from these options (${reason}). An owner's push that applies, or overwriting the repository from the repository sync, lifts it.`;
