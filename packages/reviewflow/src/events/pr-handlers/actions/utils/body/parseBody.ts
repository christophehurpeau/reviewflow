import type { Options } from "@reviewflow/core";
import type { ActionKeys } from "./prActions.ts";
import { actionRegexps } from "./prActions.ts";
import { optionsRegexps } from "./prOptions.ts";

export type { Options } from "@reviewflow/core";

const optionsHeadingRegexp = /^####? Options:/gm;

/**
 * The options and actions the bot writes last, after the commit notes it
 * copies from the pull request's commits: a checkbox in a note must not be
 * read as an option.
 */
const getOptionsSection = (content: string): string => {
  let lastHeadingIndex = -1;
  for (const match of content.matchAll(optionsHeadingRegexp)) {
    lastHeadingIndex = match.index;
  }
  return lastHeadingIndex === -1 ? content : content.slice(lastHeadingIndex);
};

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
      : match[1] === "x" || match[1] === "X";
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

export const parseCommitNotes = (content: string): string => {
  const match = /^####? Commits Notes:(.*)^####? Options:/ms.exec(content);
  return match ? match[1]!.trim() : "";
};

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
