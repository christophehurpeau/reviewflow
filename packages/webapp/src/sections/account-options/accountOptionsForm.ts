import type {
  AccountOptions,
  AccountOptionsAccountType,
  AccountOptionsInput,
  AuthorInput,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";

export type CleanTitleChoice = "conventionalCommit" | "off" | "on";
export type LintTitleChoice = "all" | "none" | "selected";
export type AllowedFilesChoice = "custom" | "default";

/**
 * An empty list of teams or of allowed files restricts everything, unlike an
 * absent one: each is a choice of its own, so a save never widens it silently.
 */
export interface AccountOptionsFormValues {
  autoAssignToCreator: boolean;
  requiresReviewRequest: boolean;
  cleanTitle: CleanTitleChoice;
  lintTitle: LintTitleChoice;
  lintTitleRepositories: RepositoryRef[];
  approveOnLabelEnabled: boolean;
  approveOnLabelNames: string[];
  approveOnLabelRepositories: RepositoryRef[];
  approveOnLabelRestrictToTeams: boolean;
  approveOnLabelTeams: TeamRef[];
  autoApproveLabelEnabled: boolean;
  autoApproveLabelAuthors: string[];
  autoApproveLabelAllowedFiles: AllowedFilesChoice;
  autoApproveLabelAllowedFilesList: string[];
}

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
    approveOnLabelEnabled: approveOnLabel !== undefined,
    approveOnLabelNames: approveOnLabel?.labelNames ?? [],
    approveOnLabelRepositories: approveOnLabel?.repositories ?? [],
    approveOnLabelRestrictToTeams:
      approveOnLabel?.commitAuthorsTeams !== undefined,
    approveOnLabelTeams: approveOnLabel?.commitAuthorsTeams ?? [],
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
  };
  if (values.approveOnLabelEnabled) {
    input.approveOnLabel = {
      labelNames: trimAll(values.approveOnLabelNames),
      repositories: values.approveOnLabelRepositories,
    };
    if (
      accountType === "Organization" &&
      values.approveOnLabelRestrictToTeams
    ) {
      input.approveOnLabel.commitAuthorsTeams = values.approveOnLabelTeams;
    }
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
