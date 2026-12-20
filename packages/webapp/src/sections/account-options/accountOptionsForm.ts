import type {
  AccountLabels,
  AccountOptions,
  AccountOptionsAccountType,
  AccountOptionsInput,
  ApproveOnLabel,
  AuthorInput,
  LabelDefinition,
  LabelRole,
  PullRequestDefaultOptions,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import { labelRoles } from "@reviewflow/modules";

export type CleanTitleChoice = "conventionalCommit" | "off" | "on";
export type LintTitleChoice = "all" | "none" | "selected";
export type AllowedFilesChoice = "custom" | "default";

export interface ApproveOnLabelRuleFormValues {
  labelNames: string[];
  repositories: RepositoryRef[];
  restrictToTeams: boolean;
  teams: TeamRef[];
}

export const emptyApproveOnLabelRule: ApproveOnLabelRuleFormValues = {
  labelNames: [""],
  repositories: [],
  restrictToTeams: false,
  teams: [],
};

/** an empty description is none */
export interface LabelFormValues {
  name: string;
  color: string;
  description: string;
}

export interface LabelRoleFormValues extends LabelFormValues {
  /** off: the role has no label, and the bot does not do what it stands for */
  enabled: boolean;
}

export const emptyLabel: LabelFormValues = {
  name: "",
  color: "#ededed",
  description: "",
};

/**
 * No rule turns approving on label off. An empty list of teams or of allowed files restricts everything, unlike an
 * absent one: each is a choice of its own, so a save never widens it silently.
 */
export interface AccountOptionsFormValues {
  autoAssignToCreator: boolean;
  requiresReviewRequest: boolean;
  cleanTitle: CleanTitleChoice;
  lintTitle: LintTitleChoice;
  lintTitleRepositories: RepositoryRef[];
  approveOnLabelRules: ApproveOnLabelRuleFormValues[];
  autoApproveLabelEnabled: boolean;
  autoApproveLabelAuthors: string[];
  autoApproveLabelAllowedFiles: AllowedFilesChoice;
  autoApproveLabelAllowedFilesList: string[];
  prDefaultOptions: PullRequestDefaultOptions;
  labelRoles: Record<LabelRole, LabelRoleFormValues>;
  extraLabels: LabelFormValues[];
  labelsToRemove: string[];
}

const toLabelFormValues = ({
  name,
  color,
  description,
}: LabelDefinition): LabelFormValues => ({
  name,
  color,
  description: description ?? "",
});

const toLabelRolesFormValues = (
  roles: AccountLabels["roles"],
): AccountOptionsFormValues["labelRoles"] =>
  Object.fromEntries(
    labelRoles.map((role) => {
      const definition = roles[role];
      return [
        role,
        definition
          ? { enabled: true, ...toLabelFormValues(definition) }
          : { enabled: false, ...emptyLabel },
      ];
    }),
  ) as AccountOptionsFormValues["labelRoles"];

const fromLabelFormValues = ({
  name,
  color,
  description,
}: LabelFormValues): LabelDefinition => {
  const definition: LabelDefinition = {
    name: name.trim(),
    color: color.trim().toLowerCase(),
  };
  if (description.trim()) definition.description = description.trim();
  return definition;
};

const fromLabelsFormValues = (
  values: AccountOptionsFormValues,
): AccountLabels => ({
  roles: Object.fromEntries(
    labelRoles
      .filter((role) => values.labelRoles[role].enabled)
      .map((role) => [role, fromLabelFormValues(values.labelRoles[role])]),
  ),
  extra: values.extraLabels.map(fromLabelFormValues),
  toRemove: values.labelsToRemove.map((name) => name.trim()),
});

const toApproveOnLabelRuleFormValues = ({
  labelNames,
  repositories,
  commitAuthorsTeams,
}: ApproveOnLabel): ApproveOnLabelRuleFormValues => ({
  labelNames,
  repositories,
  restrictToTeams: commitAuthorsTeams !== undefined,
  teams: commitAuthorsTeams ?? [],
});

const toCleanTitleChoice = (
  cleanTitle: AccountOptions["cleanTitle"],
): CleanTitleChoice => {
  if (cleanTitle === "conventionalCommit") return cleanTitle;
  return cleanTitle ? "on" : "off";
};

const fromCleanTitleChoice = (
  choice: CleanTitleChoice,
): AccountOptions["cleanTitle"] => {
  if (choice === "conventionalCommit") return choice;
  return choice === "on";
};

const toLintTitleChoice = (
  lint: AccountOptions["lintPullRequestTitleWithConventionalCommit"],
): LintTitleChoice => {
  if (Array.isArray(lint)) return "selected";
  return lint ? "all" : "none";
};

const fromLintTitleChoice = (
  choice: LintTitleChoice,
  repositories: RepositoryRef[],
): AccountOptions["lintPullRequestTitleWithConventionalCommit"] => {
  if (choice === "selected") return repositories;
  return choice === "all";
};

export const toAccountOptionsFormValues = (
  options: AccountOptions,
): AccountOptionsFormValues => {
  const lint = options.lintPullRequestTitleWithConventionalCommit;
  const { approveOnLabel, autoApproveLabel } = options;
  return {
    autoAssignToCreator: options.autoAssignToCreator,
    requiresReviewRequest: options.requiresReviewRequest,
    cleanTitle: toCleanTitleChoice(options.cleanTitle),
    lintTitle: toLintTitleChoice(lint),
    lintTitleRepositories: Array.isArray(lint) ? lint : [],
    approveOnLabelRules: (approveOnLabel ?? []).map(
      toApproveOnLabelRuleFormValues,
    ),
    autoApproveLabelEnabled: autoApproveLabel !== undefined,
    autoApproveLabelAuthors:
      autoApproveLabel?.authors.map(({ login }) => login) ?? [],
    autoApproveLabelAllowedFiles:
      autoApproveLabel?.allowedFiles === undefined ? "default" : "custom",
    autoApproveLabelAllowedFilesList: autoApproveLabel?.allowedFiles ?? [],
    prDefaultOptions: { ...options.prDefaultOptions },
    labelRoles: toLabelRolesFormValues(options.labels.roles),
    extraLabels: options.labels.extra.map(toLabelFormValues),
    labelsToRemove: options.labels.toRemove,
  };
};

const trimAll = (values: string[]): string[] =>
  values.map((value) => value.trim());

/** a login already stored keeps its id; a new one is resolved by the bot */
const toAuthorInputs = (
  logins: string[],
  storedOptions: AccountOptions,
): AuthorInput[] => {
  const storedAuthors = storedOptions.autoApproveLabel?.authors ?? [];
  return trimAll(logins).map((login) => {
    const stored = storedAuthors.find(
      (author) => author.login.toLowerCase() === login.toLowerCase(),
    );
    return stored ? { id: stored.id, login: stored.login } : { login };
  });
};

const toApproveOnLabelRule = (
  values: ApproveOnLabelRuleFormValues,
  accountType: AccountOptionsAccountType,
): ApproveOnLabel => {
  const rule: ApproveOnLabel = {
    labelNames: trimAll(values.labelNames),
    repositories: values.repositories,
  };
  if (accountType === "Organization" && values.restrictToTeams) {
    rule.commitAuthorsTeams = values.teams;
  }
  return rule;
};

interface ToAccountOptionsInputParams {
  values: AccountOptionsFormValues;
  storedOptions: AccountOptions;
  accountType: AccountOptionsAccountType;
}

export const toAccountOptionsInput = ({
  values,
  storedOptions,
  accountType,
}: ToAccountOptionsInputParams): AccountOptionsInput => {
  const input: AccountOptionsInput = {
    autoAssignToCreator: values.autoAssignToCreator,
    cleanTitle: fromCleanTitleChoice(values.cleanTitle),
    lintPullRequestTitleWithConventionalCommit: fromLintTitleChoice(
      values.lintTitle,
      values.lintTitleRepositories,
    ),
    requiresReviewRequest: values.requiresReviewRequest,
    labels: fromLabelsFormValues(values),
    prDefaultOptions: { ...values.prDefaultOptions },
  };
  if (values.approveOnLabelRules.length > 0) {
    input.approveOnLabel = values.approveOnLabelRules.map((rule) =>
      toApproveOnLabelRule(rule, accountType),
    );
  }
  if (values.autoApproveLabelEnabled) {
    input.autoApproveLabel = {
      authors: toAuthorInputs(values.autoApproveLabelAuthors, storedOptions),
    };
    if (values.autoApproveLabelAllowedFiles === "custom") {
      input.autoApproveLabel.allowedFiles = trimAll(
        values.autoApproveLabelAllowedFilesList,
      );
    }
  }
  return input;
};
