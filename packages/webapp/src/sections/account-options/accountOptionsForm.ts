import type {
  AccountLabels,
  AccountOptions,
  AccountOptionsAccountType,
  AccountOptionsInput,
  AccountOptionsSummary,
  ApproveOnLabel,
  AuthorInput,
  ExperimentalFeatures,
  LabelDefinition,
  LabelRole,
  MessageCategory,
  PullRequestDefaultOptions,
  RepositoryRef,
  TeamRef,
  TicketLink,
  TitleTicket,
  UserRef,
} from "@reviewflow/modules";
import {
  defaultDmSettings,
  labelRoles,
  messageCategories,
} from "@reviewflow/modules";

export type CleanTitleChoice = "conventionalCommit" | "off" | "on";
export type LintTitleChoice = "all" | "none" | "selected";
export type AllowedFilesChoice = "custom" | "default";
export type RepositoriesChoice = "all" | "matching";

export interface ApproveOnLabelRuleFormValues {
  labelNames: string[];
  repositories: RepositoryRef[];
  restrictToTeams: boolean;
  teams: TeamRef[];
  /** empty means none */
  slackChannelOnMerge: string;
}

export const emptyApproveOnLabelRule: ApproveOnLabelRuleFormValues = {
  labelNames: [""],
  repositories: [],
  restrictToTeams: false,
  teams: [],
  slackChannelOnMerge: "",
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
  /** `SetAccountOptionsParams.basedOn`, as of the opening of the form */
  basedOn: number | null;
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
  ignoredRepositories: string[];
  /** logins: stored ones keep their id, see `toUserInputs` */
  autoReviewers: string[];
  disableAutoMerge: boolean;
  restrictAutoMergeToEnabled: boolean;
  restrictAutoMergeTo: string[];
  autoMergeRenovateWithSkipCi: boolean;
  disableBypassMergeFor: string[];
  forcePushWarningEnabled: boolean;
  forcePushWarningMessage: string;
  forcePushWarningRepositories: RepositoriesChoice;
  forcePushWarningRepositoryPatterns: string[];
  checksAllowedToFail: string[];
  onlyEnforceProgressWhenAutomergeEnabled: boolean;
  experimentalFeatures: ExperimentalFeatures;
  botUsers: string[];
  trustedApprovalApps: string[];
  /** every category, the account's defaults over reviewflow's */
  defaultDmSettings: Record<MessageCategory, boolean>;
  titleTicketEnabled: boolean;
  titleTicket: TitleTicket;
  requireDescription: boolean;
  suggestBranchName: boolean;
  allowedBaseBranchesEnabled: boolean;
  allowedBaseBranchPatterns: string[];
  /** empty: no link */
  allowedBaseBranchesHelpUrl: string;
  /** empty: weekends only */
  publicHolidays: string;
}

export const emptyTicketLink: TicketLink = { keyPrefix: "", url: "" };

const emptyTitleTicket: TitleTicket = {
  statusName: "ticket",
  toolName: "",
  noun: "ticket",
  exampleKey: "",
  noTicketMarkers: ["[no ticket]"],
  links: [],
  excludedRepositories: [],
};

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
  slackChannelOnMerge,
}: ApproveOnLabel): ApproveOnLabelRuleFormValues => ({
  labelNames,
  repositories,
  restrictToTeams: commitAuthorsTeams !== undefined,
  teams: commitAuthorsTeams ?? [],
  slackChannelOnMerge: slackChannelOnMerge ?? "",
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

const loginsOf = (users: UserRef[]): string[] =>
  users.map(({ login }) => login);

export const toAccountOptionsFormValues = ({
  options,
  changedBy,
}: Pick<
  AccountOptionsSummary,
  "changedBy" | "options"
>): AccountOptionsFormValues => {
  const lint = options.lintPullRequestTitleWithConventionalCommit;
  const { approveOnLabel, autoApproveLabel } = options;
  const forcePushWarning = options.warnOnForcePushAfterReviewStarted;
  return {
    basedOn: changedBy?.at.getTime() ?? null,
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
    ignoredRepositories: options.ignoredRepositories,
    autoReviewers: loginsOf(options.autoReviewers),
    disableAutoMerge: options.disableAutoMerge,
    restrictAutoMergeToEnabled: options.restrictAutoMergeTo !== undefined,
    restrictAutoMergeTo: loginsOf(options.restrictAutoMergeTo ?? []),
    autoMergeRenovateWithSkipCi: options.autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: options.disableBypassMergeFor,
    forcePushWarningEnabled: forcePushWarning !== undefined,
    forcePushWarningMessage: forcePushWarning?.message ?? "",
    forcePushWarningRepositories: forcePushWarning?.repositories
      ? "matching"
      : "all",
    forcePushWarningRepositoryPatterns: forcePushWarning?.repositories ?? [],
    checksAllowedToFail: options.checksAllowedToFail,
    onlyEnforceProgressWhenAutomergeEnabled:
      options.onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: { ...options.experimentalFeatures },
    botUsers: loginsOf(options.botUsers),
    trustedApprovalApps: loginsOf(options.trustedApprovalApps),
    defaultDmSettings: { ...defaultDmSettings, ...options.defaultDmSettings },
    titleTicketEnabled: options.titleTicket !== undefined,
    titleTicket: structuredClone(options.titleTicket ?? emptyTitleTicket),
    requireDescription: options.requireDescription,
    suggestBranchName: options.suggestBranchName,
    allowedBaseBranchesEnabled: options.allowedBaseBranches !== undefined,
    allowedBaseBranchPatterns: options.allowedBaseBranches?.patterns ?? [
      "main",
    ],
    allowedBaseBranchesHelpUrl: options.allowedBaseBranches?.helpUrl ?? "",
    publicHolidays: options.publicHolidays ?? "",
  };
};

const trimAll = (values: string[]): string[] =>
  values.map((value) => value.trim());

/** a login already stored keeps its id; a new one is resolved by the bot */
const toUserInputs = (
  logins: string[],
  storedUsers: UserRef[],
): AuthorInput[] =>
  trimAll(logins).map((login) => {
    const stored = storedUsers.find(
      (user) => user.login.toLowerCase() === login.toLowerCase(),
    );
    return stored ? { id: stored.id, login: stored.login } : { login };
  });

/** only what differs from reviewflow's defaults: a later change of them applies */
const toAccountDefaultDmSettings = (
  settings: Record<MessageCategory, boolean>,
): Partial<Record<MessageCategory, boolean>> =>
  Object.fromEntries(
    messageCategories
      .filter((category) => settings[category] !== defaultDmSettings[category])
      .map((category) => [category, settings[category]]),
  );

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
  const slackChannelOnMerge = values.slackChannelOnMerge.trim();
  if (slackChannelOnMerge) rule.slackChannelOnMerge = slackChannelOnMerge;
  return rule;
};

const toTitleTicket = (ticket: TitleTicket): TitleTicket => ({
  statusName: ticket.statusName.trim(),
  toolName: ticket.toolName.trim(),
  noun: ticket.noun.trim(),
  exampleKey: ticket.exampleKey.trim(),
  noTicketMarkers: trimAll(ticket.noTicketMarkers),
  links: ticket.links.map(({ keyPrefix, url }) => ({
    keyPrefix: keyPrefix.trim(),
    url: url.trim(),
  })),
  excludedRepositories: trimAll(ticket.excludedRepositories),
});

/** `basedOn`: as of the opening of the form, see `SetAccountOptionsParams` */
export type SaveAccountOptions = (
  options: AccountOptionsInput,
  basedOn: number | null,
) => Promise<void>;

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
    ignoredRepositories: trimAll(values.ignoredRepositories),
    autoReviewers: toUserInputs(
      values.autoReviewers,
      storedOptions.autoReviewers,
    ),
    disableAutoMerge: values.disableAutoMerge,
    autoMergeRenovateWithSkipCi: values.autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: trimAll(values.disableBypassMergeFor),
    checksAllowedToFail: trimAll(values.checksAllowedToFail),
    onlyEnforceProgressWhenAutomergeEnabled:
      values.onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: { ...values.experimentalFeatures },
    botUsers: toUserInputs(values.botUsers, storedOptions.botUsers),
    trustedApprovalApps: toUserInputs(
      values.trustedApprovalApps,
      storedOptions.trustedApprovalApps,
    ),
    defaultDmSettings: toAccountDefaultDmSettings(values.defaultDmSettings),
    requireDescription: values.requireDescription,
    suggestBranchName: values.suggestBranchName,
  };
  if (values.titleTicketEnabled) {
    input.titleTicket = toTitleTicket(values.titleTicket);
  }
  if (values.allowedBaseBranchesEnabled) {
    const helpUrl = values.allowedBaseBranchesHelpUrl.trim();
    input.allowedBaseBranches = {
      patterns: trimAll(values.allowedBaseBranchPatterns),
      ...(helpUrl && { helpUrl }),
    };
  }
  if (values.publicHolidays) input.publicHolidays = values.publicHolidays;
  if (values.restrictAutoMergeToEnabled) {
    input.restrictAutoMergeTo = toUserInputs(
      values.restrictAutoMergeTo,
      storedOptions.restrictAutoMergeTo ?? [],
    );
  }
  if (values.forcePushWarningEnabled) {
    input.warnOnForcePushAfterReviewStarted = {
      message: values.forcePushWarningMessage.trim(),
      ...(values.forcePushWarningRepositories === "matching" && {
        repositories: trimAll(values.forcePushWarningRepositoryPatterns),
      }),
    };
  }
  if (values.approveOnLabelRules.length > 0) {
    input.approveOnLabel = values.approveOnLabelRules.map((rule) =>
      toApproveOnLabelRule(rule, accountType),
    );
  }
  if (values.autoApproveLabelEnabled) {
    input.autoApproveLabel = {
      authors: toUserInputs(
        values.autoApproveLabelAuthors,
        storedOptions.autoApproveLabel?.authors ?? [],
      ),
    };
    if (values.autoApproveLabelAllowedFiles === "custom") {
      input.autoApproveLabel.allowedFiles = trimAll(
        values.autoApproveLabelAllowedFilesList,
      );
    }
  }
  return input;
};
