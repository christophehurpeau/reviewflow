import type { RepositorySettings, StatusInfo } from "@reviewflow/core";
import type { AccountLabels } from "@reviewflow/modules";
import type { StepState } from "../steps/BaseStepState.ts";
import { steps } from "../steps/calcStepsState.ts";
import type { StepsState } from "../steps/calcStepsState.ts";
import type { Options } from "./parseBody.ts";
import { parseActions, parseOptions } from "./parseBody.ts";
import type { ActionKeys } from "./prActions.ts";
import { actionDescriptions } from "./prActions.ts";
import type { CommentOptionsContext } from "./prOptions.ts";
import { optionsDescriptions } from "./prOptions.ts";

export const defaultCommentBody = "This will be auto filled by reviewflow.";

const toMarkdownOptions = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  options: Options,
  defaultOptions: Options,
): string => {
  return optionsDescriptions
    .map(
      ({
        key,
        labelKey,
        description,
        icon: iconValue,
        legacy,
        isTurnedOff,
        getUnavailableReason,
      }) => {
        if (
          legacy &&
          (repositorySettings[legacy.repositorySettingKey] ||
            !defaultOptions[key])
        ) {
          return null;
        }
        if (isTurnedOff?.(optionsContext)) return null;

        const labelDescription =
          labelKey && optionsContext.labels.roles[labelKey];

        if (labelKey && !labelDescription) {
          // this option is not enabled
          return null;
        }

        const labelLink = labelDescription
          ? `[${labelDescription.name}](${repoLink}/labels/${encodeURIComponent(
              labelDescription.name,
            )}): `
          : "";
        const icon = labelLink || !iconValue ? "" : `${iconValue} `;

        const unavailableReason = getUnavailableReason?.(
          repositorySettings,
          optionsContext,
        );
        if (unavailableReason) {
          return `- :no_entry_sign: ${icon}${labelLink}Not available: ${unavailableReason}`;
        }

        const checkboxWithId = `[${
          options[key] ? "x" : " "
        }] <!-- reviewflow-${key} -->`;

        return `- ${checkboxWithId}${icon}${labelLink}${description}${
          legacy ? ` (:warning: Legacy Option: ${legacy.legacyMessage})` : ""
        }`;
      },
    )
    .filter(Boolean)
    .join("\n");
};

const toMarkdownActions = (
  repoLink: string,
  labelsConfig: AccountLabels["roles"],
): string => {
  return actionDescriptions
    .map(({ key, labelKey, description, icon: iconValue }) => {
      // should always update without ticking the box
      const checkboxWithId = `[ ] <!-- reviewflow-${key} -->`;

      const labelDescription = labelKey && labelsConfig[labelKey];

      if (labelKey && !labelDescription) {
        // this action is not enabled
        return null;
      }

      const labelLink = labelDescription
        ? `[${labelDescription.name}](${repoLink}/labels/${encodeURIComponent(
            labelDescription.name,
          )}): `
        : "";
      const icon = labelLink || !iconValue ? "" : `${iconValue} `;

      return `- ${checkboxWithId}${icon}${labelLink}${description}`;
    })
    .filter(Boolean)
    .join("\n");
};

const toMarkdownInfos = (infos: StatusInfo[]): string => {
  return infos
    .map((info) => {
      if (info.details) {
        return info.details;
      }
      if (info.url) return `[${info.title}](${info.url})`;
      return info.title;
    })
    .join("\n\n");
};

interface UpdatedBodyWithOptions {
  commentBody: string;
  options?: Options;
  actions: ActionKeys[];
}

const getEmojiFromStepsState = (stepState: StepState): string => {
  switch (stepState) {
    case "not-started":
      return "⬜";
    case "in-progress":
      return "🟡";
    case "failed":
      return "🔴";
    case "passed":
      return "☑️";
    default:
      // fallback
      return "";
  }
};

const getProgressReplacement = (stepsState: StepsState): string => {
  return `### Progress\n\n${steps
    .map(
      ({ name, key }) =>
        `${getEmojiFromStepsState(stepsState[key].state)} ${name}`,
    )
    .join("\n")}\n\n`;
};

const getInfosReplacement = (
  infoReplacement: string,
  infos?: StatusInfo[],
): string => {
  if (!infos) return infoReplacement;
  return infos.length > 0 ? `### Infos:\n\n${toMarkdownInfos(infos)}\n\n` : "";
};

const updateOptions = (
  options: Options,
  optionsToUpdate?: Partial<Options>,
): Options => {
  if (!optionsToUpdate) return options;
  return { ...options, ...optionsToUpdate };
};

const internalUpdateBodyOptionsAndInfos = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  body: string,
  options: Options,
  defaultOptions: Options,
  infos?: StatusInfo[],
): string => {
  const infosAndCommitNotesParagraph = body.replace(
    // oxlint-disable-next-line regexp/no-super-linear-backtracking, regexp/optimal-quantifier-concatenation
    /^\s*(?:(####? Progress.*)?(####? Infos.*)?(####? Commits Notes.*)?####? Options:?)?.*$/s,
    `$1${getInfosReplacement("$2", infos)}$3`,
  );

  return `${infosAndCommitNotesParagraph}### Options:\n${toMarkdownOptions(
    repositorySettings,
    repoLink,
    optionsContext,
    options,
    defaultOptions,
  )}\n### Actions:\n${toMarkdownActions(repoLink, optionsContext.labels.roles)}`;
};

export const createCommentBody = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  defaultOptions: Options,
  stepsState?: StepsState,
  infos?: StatusInfo[],
): string => {
  return internalUpdateBodyOptionsAndInfos(
    repositorySettings,
    repoLink,
    optionsContext,
    stepsState ? getProgressReplacement(stepsState) : "",
    defaultOptions,
    defaultOptions,
    infos,
  );
};

export const updateCommentOptions = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  commentBody: string,
  defaultOptions: Options,
  optionsToUpdate?: Partial<Options>,
): UpdatedBodyWithOptions => {
  const options = parseOptions(commentBody, defaultOptions);
  const updatedOptions = updateOptions(options, optionsToUpdate);

  return {
    options: updatedOptions,
    actions: parseActions(commentBody),
    commentBody: internalUpdateBodyOptionsAndInfos(
      repositorySettings,
      repoLink,
      optionsContext,
      commentBody,
      updatedOptions,
      defaultOptions,
    ),
  };
};

export const updateCommentBodyInfos = (
  commentBody: string,
  infos?: StatusInfo[],
): string => {
  return commentBody.replace(
    // *  - zero or more
    // *? - zero or more (non-greedy)
    // oxlint-disable-next-line regexp/no-useless-quantifier
    /^\s*(####? Progress:?.*?)?(?:(####? Infos:?.*?)?(####? Commits Notes:?.*?)?(####? Options.*)?)?$/s,
    `$1${getInfosReplacement("$2", infos)}$3$4`,
  );
};

export const updateCommentBodyProgress = (
  commentBody: string,
  stepsState: StepsState,
): string => {
  return commentBody.replace(
    // *  - zero or more
    // *? - zero or more (non-greedy)
    // oxlint-disable-next-line regexp/no-useless-quantifier
    /^\s*(####? Progress:?.*?)?(?:(####? Infos:?.*?)?(####? Commits Notes:?.*?)?(####? Options.*)?)?$/s,
    `${getProgressReplacement(stepsState)}$2$3$4`,
  );
};

export const updateCommentBodyCommitsNotes = (
  commentBody: string,
  commitNotes?: string,
): string => {
  // a function, so that a "$" in the notes is not read as a replacement pattern
  return commentBody.replace(
    /(?:^####? Commits Notes:.*?)?(^####? Options:)/ms,
    (_match, optionsHeading: string) =>
      !commitNotes
        ? optionsHeading
        : `### Commits Notes:\n\n${commitNotes}\n\n${optionsHeading}`,
  );
};

const DEPRECATED_START_MARKER = /<!---? do not edit after this -?-->/gi;
const DEPRECATED_END_MARKER =
  /<!---? end - don't add anything after this -?-->/gi;

const findLastMatch = (
  text: string,
  pattern: RegExp,
  endsBefore = text.length,
): RegExpExecArray | undefined => {
  let last: RegExpExecArray | undefined;
  for (const match of text.matchAll(pattern)) {
    if (match.index + match[0].length > endsBefore) break;
    last = match;
  }
  return last;
};

/**
 * Removes from the last start marker followed by an end marker to the last end
 * marker. The markers are searched one at a time: a single pattern holding
 * both backtracks over the whole body for each start marker.
 */
export const removeDeprecatedReviewflowInPrBody = (
  prBody: string | null,
): string => {
  if (!prBody) return "";
  const end = findLastMatch(prBody, DEPRECATED_END_MARKER);
  if (!end) return prBody;
  const start = findLastMatch(prBody, DEPRECATED_START_MARKER, end.index);
  if (!start) return prBody;
  return prBody.slice(0, start.index) + prBody.slice(end.index + end[0].length);
};
