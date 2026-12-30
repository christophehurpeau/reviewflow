import type { Options } from "@reviewflow/core";
import { splitCommentSections } from "./commentSections.ts";
import type { ActionKeys } from "./prActions.ts";
import { actionRegexps } from "./prActions.ts";
import { optionsRegexps } from "./prOptions.ts";

export type { Options } from "@reviewflow/core";

const getOptionsSection = (content: string): string =>
  splitCommentSections(content).options || content;

export const parseOptions = (
  content: string,
  defaultOptions: Options,
): Options => {
  const options: Partial<Options> = {};
  const optionsSection = getOptionsSection(content);

  optionsRegexps.forEach(({ key, regexp }) => {
    const match = regexp.exec(optionsSection);
    options[key] = !match
      ? defaultOptions[key] || false
      : match[1]?.toLowerCase() === "x" || match[2] === "on";
  });

  return options as Options;
};

export const parseActions = (content: string): ActionKeys[] => {
  const actions: ActionKeys[] = [];
  const optionsSection = getOptionsSection(content);

  actionRegexps.forEach(({ key, regexp }) => {
    const match = regexp.exec(optionsSection);
    if (match && (match[1] === "x" || match[1] === "X")) {
      actions.push(key);
    }
  });

  return actions;
};

/** `previousContent`: unknown when absent, every ticked action is then new */
export const parseNewlyTickedActions = (
  content: string,
  previousContent = "",
): ActionKeys[] => {
  const previousActions = parseActions(previousContent);
  return parseActions(content).filter(
    (action) => !previousActions.includes(action),
  );
};

export const parseCommitNotes = (content: string): string =>
  splitCommentSections(content)
    .commitNotes.replace(/^####? Commits Notes:?/, "")
    .trim();

export interface ParsedBody {
  options: Options;
  commitNotes: string;
}

export const parseBody = (
  content: string,
  defaultOptions: Options,
): ParsedBody => {
  return {
    options: parseOptions(content, defaultOptions),
    commitNotes: parseCommitNotes(content),
  };
};
