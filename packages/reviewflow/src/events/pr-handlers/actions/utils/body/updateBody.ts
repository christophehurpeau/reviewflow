import type {
  OptionsKeys,
  RepositorySettings,
  StatusInfo,
} from "@reviewflow/core";
import type { AccountLabels } from "@reviewflow/modules";
import type { StepsState } from "../steps/calcStepsState.ts";
import {
  INFOS_MARKER,
  OPTIONS_MARKER,
  createCommentFromSections,
  replaceCommentSections,
  splitCommentSections,
} from "./commentSections.ts";
import type { Options } from "./parseBody.ts";
import { parseActions, parseOptions } from "./parseBody.ts";
import type { ActionKeys } from "./prActions.ts";
import { actionDescriptions } from "./prActions.ts";
import type { CommentOptionsContext } from "./prOptions.ts";
import { createOptionStateMarker, optionsDescriptions } from "./prOptions.ts";
import { createProgressSection } from "./progressSection.ts";

export const defaultCommentBody = "This will be auto filled by reviewflow.";

interface GetDisplayedOptionsParams {
  repositorySettings: RepositorySettings;
  repoLink: string;
  optionsContext: CommentOptionsContext;
  defaultOptions: Options;
  options: Options;
}

interface DisplayedOption {
  key: OptionsKeys;
  labelLink?: string;
  icon?: string;
  description: string;
  legacyMessage?: string;
  unavailableReason?: string | null;
}

const getDisplayedOptions = ({
  repositorySettings,
  repoLink,
  optionsContext,
  defaultOptions,
  options,
}: GetDisplayedOptionsParams): DisplayedOption[] =>
  optionsDescriptions.flatMap((option): DisplayedOption[] => {
    const { key, labelKey, description, icon, legacy } = option;
    if (
      legacy &&
      (repositorySettings[legacy.repositorySettingKey] ||
        (!defaultOptions[key] && !options[key]))
    ) {
      return [];
    }
    if (option.isTurnedOff?.(optionsContext)) return [];

    const label = labelKey && optionsContext.labels.roles[labelKey];
    if (labelKey && !label) return [];

    return [
      {
        key,
        labelLink:
          label &&
          `[${label.name}](${repoLink}/labels/${encodeURIComponent(label.name)})`,
        icon,
        description,
        legacyMessage: legacy?.legacyMessage,
        unavailableReason: option.getUnavailableReason?.(
          repositorySettings,
          optionsContext,
        ),
      },
    ];
  });

const toEditableOption = (
  {
    key,
    labelLink,
    icon,
    description,
    legacyMessage,
    unavailableReason,
  }: DisplayedOption,
  isOn: boolean,
): string => {
  const title = labelLink ? `${labelLink}:` : icon;
  if (unavailableReason) {
    return `- :no_entry_sign: ${title} Not available: ${unavailableReason}`;
  }
  return `- [${isOn ? "x" : " "}] <!-- reviewflow-${key} -->${title} ${description}${
    legacyMessage ? ` (:warning: Legacy Option: ${legacyMessage})` : ""
  }`;
};

/** A list item starting with the marker would be html, its link left as text. */
const toReadonlyOption = ({
  key,
  labelLink,
  icon,
  description,
}: DisplayedOption): string => {
  const text = labelLink ? `${labelLink}: enabled` : `${icon} ${description}`;
  return `- ${text} ${createOptionStateMarker(key, true)}`;
};

/**
 * Only the options that are on are shown. The others keep their state in a
 * hidden marker, to be found again if the pull request is reopened.
 */
const toReadonlyOptions = (
  displayedOptions: DisplayedOption[],
  options: Options,
): string => {
  const availableOptions = displayedOptions.filter(
    ({ unavailableReason }) => !unavailableReason,
  );
  const hiddenMarkers = availableOptions
    .filter(({ key }) => !options[key])
    .map(({ key }) => createOptionStateMarker(key, false));
  const shownOptions = availableOptions
    .filter(({ key }) => options[key])
    .map(toReadonlyOption);
  return [...hiddenMarkers, ...shownOptions].join("\n");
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

/** An advice for the author, which nothing waits for. */
export interface CommentTip {
  type: "tip";
  text: string;
}

export type CommentInfo = CommentTip | StatusInfo;

const toMarkdownAlert = (kind: "TIP" | "WARNING", text: string): string =>
  [`[!${kind}]`, ...text.split("\n")].map((line) => `> ${line}`).join("\n");

const toMarkdownInfo = (info: CommentInfo): string => {
  if (info.type === "tip") return toMarkdownAlert("TIP", info.text);
  const text =
    info.details ?? (info.url ? `[${info.title}](${info.url})` : info.title);
  return info.type === "failure" ? toMarkdownAlert("WARNING", text) : text;
};

interface UpdatedBodyWithOptions {
  commentBody: string;
  options?: Options;
  actions: ActionKeys[];
}

/** What the author had to do no longer matters once the pull request is closed. */
export const filterClosedPullRequestInfos = (
  infos: CommentInfo[],
): CommentInfo[] => infos.filter(({ type }) => type === "success");

const createInfosSection = (infos: CommentInfo[]): string =>
  infos.length > 0
    ? `${INFOS_MARKER}\n${infos.map(toMarkdownInfo).join("\n\n")}\n\n`
    : "";

const createOptionsSection = (params: GetDisplayedOptionsParams): string => {
  const { repoLink, optionsContext, options } = params;
  const displayedOptions = getDisplayedOptions(params);

  if (optionsContext.isPullRequestClosed) {
    return `${OPTIONS_MARKER}\n${toReadonlyOptions(displayedOptions, options)}`;
  }

  return [
    OPTIONS_MARKER,
    ...displayedOptions.map((option) =>
      toEditableOption(option, options[option.key]),
    ),
    "",
    "**Actions**",
    "",
    toMarkdownActions(repoLink, optionsContext.labels.roles),
  ].join("\n");
};

export const createCommentBody = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  defaultOptions: Options,
  stepsState?: StepsState,
  infos: CommentInfo[] = [],
): string =>
  createCommentFromSections({
    progress: stepsState ? createProgressSection(stepsState) : "",
    infos: createInfosSection(infos),
    options: createOptionsSection({
      repositorySettings,
      repoLink,
      optionsContext,
      options: defaultOptions,
      defaultOptions,
    }),
  });

export const updateCommentOptions = (
  repositorySettings: RepositorySettings,
  repoLink: string,
  optionsContext: CommentOptionsContext,
  commentBody: string,
  defaultOptions: Options,
  optionsToUpdate?: Partial<Options>,
): UpdatedBodyWithOptions => {
  const options = {
    ...parseOptions(commentBody, defaultOptions),
    ...optionsToUpdate,
  };

  return {
    options,
    actions: parseActions(commentBody),
    commentBody: createCommentFromSections({
      ...splitCommentSections(commentBody),
      options: createOptionsSection({
        repositorySettings,
        repoLink,
        optionsContext,
        options,
        defaultOptions,
      }),
    }),
  };
};

export const updateCommentBodyInfos = (
  commentBody: string,
  infos: CommentInfo[],
): string =>
  replaceCommentSections(commentBody, { infos: createInfosSection(infos) });

export const updateCommentBodyProgress = (
  commentBody: string,
  stepsState: StepsState,
): string =>
  replaceCommentSections(commentBody, {
    progress: createProgressSection(stepsState),
  });

export const updateCommentBodyCommitsNotes = (
  commentBody: string,
  commitNotes?: string,
): string =>
  replaceCommentSections(commentBody, {
    commitNotes: commitNotes ? `### Commits Notes:\n\n${commitNotes}\n\n` : "",
  });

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
