import type {
  AccountOptions,
  AccountOptionsAccountType,
  AccountOptionsInput,
  ApproveOnLabel,
  AuthorInput,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";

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
}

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
    labels: storedOptions.labels,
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
