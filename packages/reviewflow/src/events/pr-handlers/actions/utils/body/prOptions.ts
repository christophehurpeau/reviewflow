import type {
  Options,
  OptionsKeys,
  RepositorySettings,
} from "@reviewflow/core";
import { options } from "@reviewflow/core";
import type { AccountOptions, LabelRole } from "@reviewflow/modules";
import type { RepoContext } from "../../../../../context/repoContext.ts";
import type { PullRequestLabels } from "../../../utils/PullRequestData.ts";
import hasLabelInPR from "../labels/hasLabelInPR.ts";

export const optionsRegexps: {
  key: OptionsKeys;
  regexp: RegExp;
}[] = options.map((option) => ({
  key: option,
  regexp: new RegExp(
    `\\[([ xX]?)]\\s*<!-- reviewflow-${option} -->|<!-- reviewflow-${option}:(on|off) -->`,
  ),
}));

/** what the comment's options are written from, besides the repository's settings */
export interface CommentOptionsContext extends Pick<
  AccountOptions,
  "disableAutoMerge" | "labels"
> {
  /** the merge setting that applies to the author has them merge themselves */
  isMergedByAuthor: boolean;
  /** merged or not: nothing can be changed until it is reopened */
  isPullRequestClosed: boolean;
}

/** Keeps the state of an option written without a checkbox. */
export const createOptionStateMarker = (
  key: OptionsKeys,
  isOn: boolean,
): string => `<!-- reviewflow-${key}:${isOn ? "on" : "off"} -->`;

interface OptionDisplay {
  key: OptionsKeys;
  labelKey?: LabelRole;
  icon?: string;
  description: string;
  /** turned off on purpose by the account: not written at all */
  isTurnedOff?: (optionsContext: CommentOptionsContext) => boolean;
  /**
   * Why the option cannot be used, null when it can. It is then written without
   * a checkbox: its state is the one of its label, see `calcDefaultOptions`.
   */
  getUnavailableReason?: (
    settings: RepositorySettings,
    optionsContext: CommentOptionsContext,
  ) => string | null;
  legacy?: {
    repositorySettingKey: keyof RepositorySettings;
    legacyMessage?: string;
  };
}

export const optionsDescriptions: OptionDisplay[] = [
  {
    key: "autoMerge",
    labelKey: "merge/automerge",
    description:
      "Merge this PR automatically once its checks and reviews have passed. When the branch has to be up to date, the base branch is merged into it first, one PR at a time in the repository.",
    isTurnedOff: ({ disableAutoMerge }) => disableAutoMerge,
    getUnavailableReason: (
      { defaultBranchProtectionRules, allowAutoMerge },
      { isMergedByAuthor },
    ) => {
      if (!allowAutoMerge) {
        return "auto-merge is not allowed in the settings of this repository.";
      }
      if (defaultBranchProtectionRules?.requiresStatusChecks === false) {
        return `the default branch requires no status checks. Make sure ${process.env.REVIEWFLOW_NAME} is one of them.`;
      }
      if (isMergedByAuthor) {
        return "auto-merge is not allowed for this PR, its author merges it themselves.";
      }
      return null;
    },
    // requiredStatusChecks.find(    ({ context }) => context === "reviewflow"      ),
  },
  {
    key: "autoMergeWithSkipCi",
    labelKey: "merge/skip-ci",
    description:
      "Add `[skip ci]` to the commit when this PR is merged by automerge.",
  },
  {
    key: "deleteAfterMerge",
    icon: ":recycle:",
    description: "Automatically delete the branch after this PR is merged.",
    legacy: {
      repositorySettingKey: "deleteBranchOnMerge",
      legacyMessage:
        "[Delete branch with Github Setting](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-the-automatic-deletion-of-branches)",
    },
  },
];

export const calcDefaultOptions = (
  repoContext: RepoContext,
  pullRequestLabels: PullRequestLabels,
): Options => {
  const automergeLabel = repoContext.labels["merge/automerge"];
  const skipCiLabel = repoContext.labels["merge/skip-ci"];

  const prHasSkipCiLabel = hasLabelInPR(pullRequestLabels, skipCiLabel);
  const prHasAutoMergeLabel = hasLabelInPR(pullRequestLabels, automergeLabel);

  return {
    ...repoContext.options.prDefaultOptions,
    autoMergeWithSkipCi: prHasSkipCiLabel,
    autoMerge: prHasAutoMergeLabel,
  };
};
