import type { MessageCategory } from "../dm/MessageCategory.ts";
import { isMessageCategory } from "../dm/defaultDmSettings.ts";
import type {
  AccountLabels,
  LabelDefinition,
  LabelRole,
} from "./AccountLabels.ts";
import { checkAccountLabels, isLabelRole } from "./AccountLabels.ts";
import type {
  AccountOptions,
  AllowedBaseBranches,
  ApproveOnLabel,
  AutoApproveLabel,
  ExperimentalFeatures,
  ForcePushWarning,
  PullRequestDefaultOptions,
  RepositoryRef,
  TeamRef,
  TicketLink,
  TitleTicket,
  UserRef,
} from "./AccountOptions.ts";
import {
  defaultAccountOptions,
  isPublicHolidaysFormat,
  isSlackChannelId,
} from "./AccountOptions.ts";
import {
  MAX_LIST_ENTRIES,
  MAX_PATTERN_LENGTH,
  MAX_REPOSITORY_LIST_ENTRIES,
} from "./accountOptionsLimits.ts";

/** at the root of the account's sync repository */
export const ACCOUNT_OPTIONS_FILE_PATH = "reviewflow.json";

/** an entry written by hand may only name what it references */
type WithOptionalId<Ref extends { id: number }> = Omit<Ref, "id"> & {
  id?: number;
};

export type RepositoryRefInFile = WithOptionalId<RepositoryRef>;
export type TeamRefInFile = WithOptionalId<TeamRef>;
export type UserRefInFile = WithOptionalId<UserRef>;

export interface ApproveOnLabelInFile {
  labelNames: string[];
  repositories: RepositoryRefInFile[];
  commitAuthorsTeams?: TeamRefInFile[];
  slackChannelOnMerge?: string;
}

/** `reviewflow.json` once parsed, before its entries without an id are resolved */
export interface AccountOptionsFile {
  autoAssignToCreator: boolean;
  cleanTitle: boolean | "conventionalCommit";
  lintPullRequestTitleWithConventionalCommit: boolean | RepositoryRefInFile[];
  requiresReviewRequest: boolean;
  approveOnLabel?: ApproveOnLabelInFile[];
  autoApproveLabel?: {
    authors: UserRefInFile[];
    allowedFiles?: string[];
  };
  /** absent: the stored labels are kept, see `resolveAccountOptionsFile` */
  labels?: AccountLabels;
  prDefaultOptions: PullRequestDefaultOptions;
  ignoredRepositories: string[];
  autoReviewers: UserRefInFile[];
  disableAutoMerge: boolean;
  restrictAutoMergeTo?: UserRefInFile[];
  autoMergeRenovateWithSkipCi: boolean;
  disableBypassMergeFor: string[];
  warnOnForcePushAfterReviewStarted?: ForcePushWarning;
  checksAllowedToFail: string[];
  onlyEnforceProgressWhenAutomergeEnabled: boolean;
  experimentalFeatures: ExperimentalFeatures;
  botUsers: UserRefInFile[];
  trustedApprovalApps: UserRefInFile[];
  defaultDmSettings: Partial<Record<MessageCategory, boolean>>;
  titleTicket?: TitleTicket;
  requireDescription: boolean;
  suggestBranchName: boolean;
  allowedBaseBranches?: AllowedBaseBranches;
  publicHolidays?: string;
}

/** every GitHub account the file names, to resolve */
export const userRefsInFile = (file: AccountOptionsFile): UserRefInFile[] => [
  ...(file.autoApproveLabel?.authors ?? []),
  ...file.autoReviewers,
  ...(file.restrictAutoMergeTo ?? []),
  ...file.botUsers,
  ...file.trustedApprovalApps,
];

export type ParseAccountOptionsFileResult =
  | { valid: true; file: AccountOptionsFile }
  | { valid: false; reason: string };

class InvalidFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidFileError";
  }
}

type JsonObject = Record<string, unknown>;

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readObject = (
  value: unknown,
  path: string,
  allowedKeys: readonly string[],
): JsonObject => {
  if (!isJsonObject(value)) {
    throw new InvalidFileError(
      path === ""
        ? "the file must hold an object"
        : `\`${path}\` must be an object`,
    );
  }
  const unknownKey = Object.keys(value).find(
    (key) => !allowedKeys.includes(key),
  );
  if (unknownKey !== undefined) {
    const keyPath = path === "" ? unknownKey : `${path}.${unknownKey}`;
    throw new InvalidFileError(`\`${keyPath}\` is not an option`);
  }
  return value;
};

const readBoolean = (value: unknown, path: string): boolean => {
  if (typeof value !== "boolean") {
    throw new InvalidFileError(`\`${path}\` must be true or false`);
  }
  return value;
};

const readNonEmptyString = (value: unknown, path: string): string => {
  if (typeof value !== "string" || value.trim() === "") {
    throw new InvalidFileError(`\`${path}\` must be a non-empty string`);
  }
  return value;
};

const readPublicHolidays = (value: unknown, path: string): string => {
  const publicHolidays = readNonEmptyString(value, path);
  if (!isPublicHolidaysFormat(publicHolidays)) {
    throw new InvalidFileError(
      `\`${path}\` must be the code of a country, such as FR, or of one of its regions, such as FR-57`,
    );
  }
  return publicHolidays;
};

const readSlackChannelId = (value: unknown, path: string): string => {
  const channel = readNonEmptyString(value, path);
  if (!isSlackChannelId(channel)) {
    throw new InvalidFileError(
      `\`${path}\` must be the id of a Slack channel, such as C0123ABCD`,
    );
  }
  return channel;
};

const readArray = <T>(
  value: unknown,
  path: string,
  readItem: (item: unknown, itemPath: string) => T,
  maxEntries: number = MAX_LIST_ENTRIES,
): T[] => {
  if (!Array.isArray(value)) {
    throw new InvalidFileError(`\`${path}\` must be an array`);
  }
  if (value.length > maxEntries) {
    throw new InvalidFileError(
      `\`${path}\` must have at most ${maxEntries} entries`,
    );
  }
  return value.map((item, index) => readItem(item, `${path}[${index}]`));
};

const readId = (value: unknown, path: string): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
    throw new InvalidFileError(`\`${path}\` must be a positive integer`);
  }
  return value;
};

const readOptionalId = (object: JsonObject, path: string): { id?: number } =>
  object.id === undefined ? {} : { id: readId(object.id, `${path}.id`) };

/** a repository or a team */
const readNamedRef = (item: unknown, path: string): RepositoryRefInFile => {
  const object = readObject(item, path, ["id", "name"]);
  return {
    ...readOptionalId(object, path),
    name: readNonEmptyString(object.name, `${path}.name`),
  };
};

const readRepositoryRefs = (
  value: unknown,
  path: string,
): RepositoryRefInFile[] =>
  readArray(value, path, readNamedRef, MAX_REPOSITORY_LIST_ENTRIES);

const readUserRef = (item: unknown, path: string): UserRefInFile => {
  const object = readObject(item, path, ["id", "login"]);
  return {
    ...readOptionalId(object, path),
    login: readNonEmptyString(object.login, `${path}.login`),
  };
};

const readCleanTitle = (
  value: unknown,
  path: string,
): AccountOptionsFile["cleanTitle"] => {
  if (typeof value === "boolean" || value === "conventionalCommit") {
    return value;
  }
  throw new InvalidFileError(
    `\`${path}\` must be true, false or "conventionalCommit"`,
  );
};

const readLintTitle = (
  value: unknown,
  path: string,
): AccountOptionsFile["lintPullRequestTitleWithConventionalCommit"] => {
  if (typeof value === "boolean") return value;
  if (Array.isArray(value)) return readRepositoryRefs(value, path);
  throw new InvalidFileError(
    `\`${path}\` must be true, false or a list of repositories`,
  );
};

const readPattern = (value: unknown, path: string): string => {
  const pattern = readNonEmptyString(value, path);
  if (pattern.length > MAX_PATTERN_LENGTH) {
    throw new InvalidFileError(
      `\`${path}\` must be at most ${MAX_PATTERN_LENGTH} characters`,
    );
  }
  return pattern;
};

const readPatterns = (value: unknown, path: string): string[] =>
  readArray(value, path, readPattern);

const readRepositoryPatterns = (value: unknown, path: string): string[] =>
  readArray(value, path, readPattern, MAX_REPOSITORY_LIST_ENTRIES);

const readApproveOnLabelRule = (
  value: unknown,
  path: string,
): ApproveOnLabelInFile => {
  const object = readObject(value, path, [
    "labelNames",
    "repositories",
    "commitAuthorsTeams",
    "slackChannelOnMerge",
  ]);
  const approveOnLabel: ApproveOnLabelInFile = {
    labelNames: readArray(
      object.labelNames,
      `${path}.labelNames`,
      readNonEmptyString,
    ),
    repositories: readRepositoryRefs(
      object.repositories,
      `${path}.repositories`,
    ),
  };
  if (object.commitAuthorsTeams !== undefined) {
    approveOnLabel.commitAuthorsTeams = readArray(
      object.commitAuthorsTeams,
      `${path}.commitAuthorsTeams`,
      readNamedRef,
    );
  }
  if (object.slackChannelOnMerge !== undefined) {
    approveOnLabel.slackChannelOnMerge = readSlackChannelId(
      object.slackChannelOnMerge,
      `${path}.slackChannelOnMerge`,
    );
  }
  return approveOnLabel;
};

/**
 * A single rule written as an object is read as a list of one: files of sync
 * repositories hold that form until the bot next writes them.
 */
const readApproveOnLabel = (
  value: unknown,
  path: string,
): ApproveOnLabelInFile[] =>
  isJsonObject(value)
    ? [readApproveOnLabelRule(value, path)]
    : readArray(value, path, readApproveOnLabelRule);

const readAllowedFilePattern = (value: unknown, path: string): string => {
  const pattern = readPattern(value, path);
  if (pattern.split("/").includes("..")) {
    throw new InvalidFileError(`\`${path}\` must not hold \`..\``);
  }
  return pattern;
};

const readAutoApproveLabel = (
  value: unknown,
  path: string,
): NonNullable<AccountOptionsFile["autoApproveLabel"]> => {
  const object = readObject(value, path, ["authors", "allowedFiles"]);
  const autoApproveLabel: NonNullable<AccountOptionsFile["autoApproveLabel"]> =
    { authors: readArray(object.authors, `${path}.authors`, readUserRef) };
  if (object.allowedFiles !== undefined) {
    autoApproveLabel.allowedFiles = readArray(
      object.allowedFiles,
      `${path}.allowedFiles`,
      readAllowedFilePattern,
    );
  }
  return autoApproveLabel;
};

const readString = (value: unknown, path: string): string => {
  if (typeof value !== "string") {
    throw new InvalidFileError(`\`${path}\` must be a string`);
  }
  return value;
};

const readLabelDefinition = (value: unknown, path: string): LabelDefinition => {
  const object = readObject(value, path, ["name", "color", "description"]);
  const definition: LabelDefinition = {
    name: readNonEmptyString(object.name, `${path}.name`),
    color: readNonEmptyString(object.color, `${path}.color`),
  };
  if (object.description !== undefined) {
    const description = readString(object.description, `${path}.description`);
    if (description !== "") definition.description = description;
  }
  return definition;
};

const readLabelRoles = (
  value: unknown,
  path: string,
): AccountLabels["roles"] => {
  if (!isJsonObject(value)) {
    throw new InvalidFileError(`\`${path}\` must be an object`);
  }
  const roles: AccountLabels["roles"] = {};
  for (const [role, definition] of Object.entries(value)) {
    if (!isLabelRole(role)) {
      throw new InvalidFileError(`\`${path}.${role}\` is not a label role`);
    }
    roles[role satisfies LabelRole] = readLabelDefinition(
      definition,
      `${path}.${role}`,
    );
  }
  return roles;
};

const readLabels = (value: unknown, path: string): AccountLabels => {
  const object = readObject(value, path, ["roles", "extra", "toRemove"]);
  const labels: AccountLabels = {
    roles:
      object.roles === undefined
        ? {}
        : readLabelRoles(object.roles, `${path}.roles`),
    extra:
      object.extra === undefined
        ? []
        : readArray(object.extra, `${path}.extra`, readLabelDefinition),
    toRemove:
      object.toRemove === undefined
        ? []
        : readArray(object.toRemove, `${path}.toRemove`, readNonEmptyString),
  };
  const refusal = checkAccountLabels(labels, path);
  if (refusal) throw new InvalidFileError(refusal);
  return labels;
};

const PULL_REQUEST_DEFAULT_OPTIONS_KEYS = [
  "autoMerge",
  "autoMergeWithSkipCi",
  "deleteAfterMerge",
] as const satisfies readonly (keyof PullRequestDefaultOptions)[];

/** a missing key takes its default, as at the root of the file */
const readPullRequestDefaultOptions = (
  value: unknown,
  path: string,
): PullRequestDefaultOptions => {
  const object = readObject(value, path, PULL_REQUEST_DEFAULT_OPTIONS_KEYS);
  const readOr = (key: keyof PullRequestDefaultOptions): boolean =>
    object[key] === undefined
      ? defaultAccountOptions.prDefaultOptions[key]
      : readBoolean(object[key], `${path}.${key}`);
  return {
    autoMerge: readOr("autoMerge"),
    autoMergeWithSkipCi: readOr("autoMergeWithSkipCi"),
    deleteAfterMerge: readOr("deleteAfterMerge"),
  };
};

const readUserRefs = (value: unknown, path: string): UserRefInFile[] =>
  readArray(value, path, readUserRef);

const readForcePushWarning = (
  value: unknown,
  path: string,
): ForcePushWarning => {
  const object = readObject(value, path, ["repositories", "message"]);
  const warning: ForcePushWarning = {
    message: readNonEmptyString(object.message, `${path}.message`),
  };
  if (object.repositories !== undefined) {
    warning.repositories = readRepositoryPatterns(
      object.repositories,
      `${path}.repositories`,
    );
  }
  return warning;
};

const EXPERIMENTAL_FEATURES_KEYS = [
  "conventionalCommitBangBreakingChange",
  "autoCloseAbandonedPrs",
] as const satisfies readonly (keyof ExperimentalFeatures)[];

const readExperimentalFeatures = (
  value: unknown,
  path: string,
): ExperimentalFeatures => {
  const object = readObject(value, path, EXPERIMENTAL_FEATURES_KEYS);
  const readOr = (key: keyof ExperimentalFeatures): boolean =>
    object[key] === undefined
      ? defaultAccountOptions.experimentalFeatures[key]
      : readBoolean(object[key], `${path}.${key}`);
  return {
    conventionalCommitBangBreakingChange: readOr(
      "conventionalCommitBangBreakingChange",
    ),
    autoCloseAbandonedPrs: readOr("autoCloseAbandonedPrs"),
  };
};

const readDmSettings = (
  value: unknown,
  path: string,
): Partial<Record<MessageCategory, boolean>> => {
  if (!isJsonObject(value)) {
    throw new InvalidFileError(`\`${path}\` must be an object`);
  }
  const settings: Partial<Record<MessageCategory, boolean>> = {};
  for (const [category, enabled] of Object.entries(value)) {
    if (!isMessageCategory(category)) {
      throw new InvalidFileError(
        `\`${path}.${category}\` is not a message category`,
      );
    }
    settings[category] = readBoolean(enabled, `${path}.${category}`);
  }
  return settings;
};

const readTicketLink = (value: unknown, path: string): TicketLink => {
  const object = readObject(value, path, ["keyPrefix", "url"]);
  return {
    keyPrefix: readString(object.keyPrefix, `${path}.keyPrefix`),
    url: readNonEmptyString(object.url, `${path}.url`),
  };
};

const readTitleTicket = (value: unknown, path: string): TitleTicket => {
  const object = readObject(value, path, [
    "statusName",
    "toolName",
    "noun",
    "exampleKey",
    "noTicketMarkers",
    "links",
    "excludedRepositories",
  ]);
  return {
    statusName: readNonEmptyString(object.statusName, `${path}.statusName`),
    toolName: readNonEmptyString(object.toolName, `${path}.toolName`),
    noun: readNonEmptyString(object.noun, `${path}.noun`),
    exampleKey: readNonEmptyString(object.exampleKey, `${path}.exampleKey`),
    noTicketMarkers:
      object.noTicketMarkers === undefined
        ? []
        : readPatterns(object.noTicketMarkers, `${path}.noTicketMarkers`),
    links:
      object.links === undefined
        ? []
        : readArray(object.links, `${path}.links`, readTicketLink),
    excludedRepositories:
      object.excludedRepositories === undefined
        ? []
        : readRepositoryPatterns(
            object.excludedRepositories,
            `${path}.excludedRepositories`,
          ),
  };
};

const readAllowedBaseBranches = (
  value: unknown,
  path: string,
): AllowedBaseBranches => {
  const object = readObject(value, path, ["patterns", "helpUrl"]);
  const allowed: AllowedBaseBranches = {
    patterns: readPatterns(object.patterns, `${path}.patterns`),
  };
  if (object.helpUrl !== undefined) {
    allowed.helpUrl = readNonEmptyString(object.helpUrl, `${path}.helpUrl`);
  }
  return allowed;
};

const ACCOUNT_OPTIONS_KEYS = [
  "autoAssignToCreator",
  "cleanTitle",
  "lintPullRequestTitleWithConventionalCommit",
  "requiresReviewRequest",
  "approveOnLabel",
  "autoApproveLabel",
  "labels",
  "prDefaultOptions",
  "ignoredRepositories",
  "autoReviewers",
  "disableAutoMerge",
  "restrictAutoMergeTo",
  "autoMergeRenovateWithSkipCi",
  "disableBypassMergeFor",
  "warnOnForcePushAfterReviewStarted",
  "checksAllowedToFail",
  "onlyEnforceProgressWhenAutomergeEnabled",
  "experimentalFeatures",
  "botUsers",
  "trustedApprovalApps",
  "defaultDmSettings",
  "titleTicket",
  "requireDescription",
  "suggestBranchName",
  "allowedBaseBranches",
  "publicHolidays",
] as const satisfies readonly (keyof AccountOptions)[];

/** names the JSON Schema of the file for editors: read, never applied */
const SCHEMA_KEY = "$schema";

const readAccountOptionsFile = (value: unknown): AccountOptionsFile => {
  const object = readObject(value, "", [...ACCOUNT_OPTIONS_KEYS, SCHEMA_KEY]);
  if (object[SCHEMA_KEY] !== undefined) {
    readString(object[SCHEMA_KEY], SCHEMA_KEY);
  }
  const readOr = <T>(
    key: (typeof ACCOUNT_OPTIONS_KEYS)[number],
    read: (value: unknown, path: string) => T,
    defaultValue: T,
  ): T => (object[key] === undefined ? defaultValue : read(object[key], key));

  const file: AccountOptionsFile = {
    autoAssignToCreator: readOr(
      "autoAssignToCreator",
      readBoolean,
      defaultAccountOptions.autoAssignToCreator,
    ),
    cleanTitle: readOr(
      "cleanTitle",
      readCleanTitle,
      defaultAccountOptions.cleanTitle,
    ),
    lintPullRequestTitleWithConventionalCommit: readOr(
      "lintPullRequestTitleWithConventionalCommit",
      readLintTitle,
      defaultAccountOptions.lintPullRequestTitleWithConventionalCommit,
    ),
    requiresReviewRequest: readOr(
      "requiresReviewRequest",
      readBoolean,
      defaultAccountOptions.requiresReviewRequest,
    ),
    prDefaultOptions: readOr(
      "prDefaultOptions",
      readPullRequestDefaultOptions,
      { ...defaultAccountOptions.prDefaultOptions },
    ),
    ignoredRepositories: readOr(
      "ignoredRepositories",
      readRepositoryPatterns,
      [],
    ),
    autoReviewers: readOr("autoReviewers", readUserRefs, []),
    disableAutoMerge: readOr(
      "disableAutoMerge",
      readBoolean,
      defaultAccountOptions.disableAutoMerge,
    ),
    autoMergeRenovateWithSkipCi: readOr(
      "autoMergeRenovateWithSkipCi",
      readBoolean,
      defaultAccountOptions.autoMergeRenovateWithSkipCi,
    ),
    disableBypassMergeFor: readOr(
      "disableBypassMergeFor",
      readRepositoryPatterns,
      [],
    ),
    checksAllowedToFail: readOr("checksAllowedToFail", readPatterns, []),
    onlyEnforceProgressWhenAutomergeEnabled: readOr(
      "onlyEnforceProgressWhenAutomergeEnabled",
      readBoolean,
      defaultAccountOptions.onlyEnforceProgressWhenAutomergeEnabled,
    ),
    experimentalFeatures: readOr(
      "experimentalFeatures",
      readExperimentalFeatures,
      { ...defaultAccountOptions.experimentalFeatures },
    ),
    botUsers: readOr("botUsers", readUserRefs, []),
    trustedApprovalApps: readOr("trustedApprovalApps", readUserRefs, []),
    defaultDmSettings: readOr("defaultDmSettings", readDmSettings, {}),
    requireDescription: readOr(
      "requireDescription",
      readBoolean,
      defaultAccountOptions.requireDescription,
    ),
    suggestBranchName: readOr(
      "suggestBranchName",
      readBoolean,
      defaultAccountOptions.suggestBranchName,
    ),
  };
  if (object.titleTicket !== undefined) {
    file.titleTicket = readTitleTicket(object.titleTicket, "titleTicket");
  }
  if (object.allowedBaseBranches !== undefined) {
    file.allowedBaseBranches = readAllowedBaseBranches(
      object.allowedBaseBranches,
      "allowedBaseBranches",
    );
  }
  if (object.publicHolidays !== undefined) {
    file.publicHolidays = readPublicHolidays(
      object.publicHolidays,
      "publicHolidays",
    );
  }
  if (object.restrictAutoMergeTo !== undefined) {
    file.restrictAutoMergeTo = readUserRefs(
      object.restrictAutoMergeTo,
      "restrictAutoMergeTo",
    );
  }
  if (object.warnOnForcePushAfterReviewStarted !== undefined) {
    file.warnOnForcePushAfterReviewStarted = readForcePushWarning(
      object.warnOnForcePushAfterReviewStarted,
      "warnOnForcePushAfterReviewStarted",
    );
  }
  if (object.approveOnLabel !== undefined) {
    file.approveOnLabel = readApproveOnLabel(
      object.approveOnLabel,
      "approveOnLabel",
    );
  }
  if (object.autoApproveLabel !== undefined) {
    file.autoApproveLabel = readAutoApproveLabel(
      object.autoApproveLabel,
      "autoApproveLabel",
    );
  }
  if (object.labels !== undefined) {
    file.labels = readLabels(object.labels, "labels");
  }
  return file;
};

/**
 * Validates `reviewflow.json`: an unknown key or a wrong type makes the whole
 * file invalid, a missing key takes its default. Entries are not resolved
 * here, see `resolveAccountOptionsFile`.
 */
export const parseAccountOptionsFile = (
  content: string,
): ParseAccountOptionsFileResult => {
  let json: unknown;
  try {
    json = JSON.parse(content);
  } catch {
    return { valid: false, reason: "the file is not valid JSON" };
  }
  try {
    return { valid: true, file: readAccountOptionsFile(json) };
  } catch (error) {
    if (error instanceof InvalidFileError) {
      return { valid: false, reason: error.message };
    }
    throw error;
  }
};

const serializeApproveOnLabelRule = (rule: ApproveOnLabel): ApproveOnLabel => {
  const serialized: ApproveOnLabel = {
    labelNames: rule.labelNames,
    repositories: rule.repositories.map(({ id, name }) => ({ id, name })),
  };
  if (rule.commitAuthorsTeams) {
    serialized.commitAuthorsTeams = rule.commitAuthorsTeams.map(
      ({ id, name }) => ({ id, name }),
    );
  }
  if (rule.slackChannelOnMerge) {
    serialized.slackChannelOnMerge = rule.slackChannelOnMerge;
  }
  return serialized;
};

const serializeLabelDefinition = ({
  name,
  color,
  description,
}: LabelDefinition): LabelDefinition =>
  description === undefined ? { name, color } : { name, color, description };

const serializeLabels = ({
  roles,
  extra,
  toRemove,
}: AccountLabels): AccountLabels => ({
  roles: Object.fromEntries(
    Object.entries(roles).map(([role, definition]) => [
      role,
      serializeLabelDefinition(definition),
    ]),
  ),
  extra: extra.map(serializeLabelDefinition),
  toRemove,
});

const serializeUserRefs = (users: UserRef[]): UserRef[] =>
  users.map(({ id, login }) => ({ id, login }));

const serializeAutoApproveLabel = ({
  authors,
  allowedFiles,
}: AutoApproveLabel): AutoApproveLabel =>
  allowedFiles
    ? { authors: serializeUserRefs(authors), allowedFiles }
    : { authors: serializeUserRefs(authors) };

const serializeForcePushWarning = ({
  repositories,
  message,
}: ForcePushWarning): ForcePushWarning =>
  repositories ? { repositories, message } : { message };

const serializeTitleTicket = (ticket: TitleTicket): TitleTicket => ({
  statusName: ticket.statusName,
  toolName: ticket.toolName,
  noun: ticket.noun,
  exampleKey: ticket.exampleKey,
  noTicketMarkers: ticket.noTicketMarkers,
  links: ticket.links.map(({ keyPrefix, url }) => ({ keyPrefix, url })),
  excludedRepositories: ticket.excludedRepositories,
});

const serializeAllowedBaseBranches = ({
  patterns,
  helpUrl,
}: AllowedBaseBranches): AllowedBaseBranches =>
  helpUrl === undefined ? { patterns } : { patterns, helpUrl };

/**
 * Every key written, in the order of the model, so that a diff stays minimal,
 * after `$schema`: `schemaUrl`, the url of the schema served by the webapp.
 */
export const serializeAccountOptionsFile = (
  options: AccountOptions,
  schemaUrl: string,
): string => {
  const lint = options.lintPullRequestTitleWithConventionalCommit;
  const { prDefaultOptions, experimentalFeatures } = options;
  const file: AccountOptions & { [SCHEMA_KEY]: string } = {
    [SCHEMA_KEY]: schemaUrl,
    autoAssignToCreator: options.autoAssignToCreator,
    cleanTitle: options.cleanTitle,
    lintPullRequestTitleWithConventionalCommit: Array.isArray(lint)
      ? lint.map(({ id, name }) => ({ id, name }))
      : lint,
    requiresReviewRequest: options.requiresReviewRequest,
    ...(options.approveOnLabel && {
      approveOnLabel: options.approveOnLabel.map(serializeApproveOnLabelRule),
    }),
    ...(options.autoApproveLabel && {
      autoApproveLabel: serializeAutoApproveLabel(options.autoApproveLabel),
    }),
    labels: serializeLabels(options.labels),
    prDefaultOptions: {
      autoMerge: prDefaultOptions.autoMerge,
      autoMergeWithSkipCi: prDefaultOptions.autoMergeWithSkipCi,
      deleteAfterMerge: prDefaultOptions.deleteAfterMerge,
    },
    ignoredRepositories: options.ignoredRepositories,
    autoReviewers: serializeUserRefs(options.autoReviewers),
    disableAutoMerge: options.disableAutoMerge,
    ...(options.restrictAutoMergeTo && {
      restrictAutoMergeTo: serializeUserRefs(options.restrictAutoMergeTo),
    }),
    autoMergeRenovateWithSkipCi: options.autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: options.disableBypassMergeFor,
    ...(options.warnOnForcePushAfterReviewStarted && {
      warnOnForcePushAfterReviewStarted: serializeForcePushWarning(
        options.warnOnForcePushAfterReviewStarted,
      ),
    }),
    checksAllowedToFail: options.checksAllowedToFail,
    onlyEnforceProgressWhenAutomergeEnabled:
      options.onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: {
      conventionalCommitBangBreakingChange:
        experimentalFeatures.conventionalCommitBangBreakingChange,
      autoCloseAbandonedPrs: experimentalFeatures.autoCloseAbandonedPrs,
    },
    botUsers: serializeUserRefs(options.botUsers),
    trustedApprovalApps: serializeUserRefs(options.trustedApprovalApps),
    defaultDmSettings: options.defaultDmSettings,
    ...(options.titleTicket && {
      titleTicket: serializeTitleTicket(options.titleTicket),
    }),
    requireDescription: options.requireDescription,
    suggestBranchName: options.suggestBranchName,
    ...(options.allowedBaseBranches && {
      allowedBaseBranches: serializeAllowedBaseBranches(
        options.allowedBaseBranches,
      ),
    }),
    ...(options.publicHolidays && { publicHolidays: options.publicHolidays }),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
};

/** what an entry of the file can reference, read by the caller */
export interface AccountOptionsKnownRefs {
  /** the account's repositories */
  repositories: RepositoryRef[];
  /** the org's teams; none for a personal account */
  teams: TeamRef[];
  /**
   * the accounts the caller read from GitHub: by id for the authors written
   * with one, by login for the others
   */
  users: UserRef[];
}

export type ResolveAccountOptionsFileResult =
  | {
      resolved: true;
      options: AccountOptions;
      /**
       * an entry had no id, an author's login is not GitHub's, or the labels
       * were absent: writing the options back records them
       */
      hasResolvedNames: boolean;
    }
  | { resolved: false; reason: string };

interface RefLookup<Ref> {
  byId: ReadonlyMap<number, Ref>;
  byName: ReadonlyMap<string, Ref>;
}

const createRefLookup = <Ref extends { id: number }>(
  refs: readonly Ref[],
  nameOf: (ref: Ref) => string,
): RefLookup<Ref> => ({
  byId: new Map(refs.map((ref) => [ref.id, ref])),
  byName: new Map(refs.map((ref) => [nameOf(ref).toLowerCase(), ref])),
});

/**
 * Turns the file into options: an entry with an id is matched by its id, its
 * name refreshed from `known`; an entry with a name only is looked up by name.
 * An id that is not in `known` is refused, as is a name matching nothing. An
 * author's login is GitHub's, read by its id: the file's may be stale or false.
 * A file without `labels` keeps `storedLabels`: files written before labels
 * were options hold none.
 */
export const resolveAccountOptionsFile = (
  file: AccountOptionsFile,
  known: AccountOptionsKnownRefs,
  storedLabels: AccountLabels,
): ResolveAccountOptionsFileResult => {
  let hasResolvedNames = file.labels === undefined;

  const repositories = createRefLookup(known.repositories, ({ name }) => name);
  const teams = createRefLookup(known.teams, ({ name }) => name);
  const users = createRefLookup(known.users, ({ login }) => login);

  const resolveNamed = <Ref extends RepositoryRef | TeamRef>(
    entry: WithOptionalId<Ref>,
    knownRefs: RefLookup<Ref>,
    kind: string,
  ): Ref => {
    if (entry.id !== undefined) {
      const byId = knownRefs.byId.get(entry.id);
      if (!byId) {
        throw new InvalidFileError(
          `${kind} ${entry.id} (\`${entry.name}\`) is not one of the account`,
        );
      }
      return byId;
    }
    const byName = knownRefs.byName.get(entry.name.toLowerCase());
    if (!byName) {
      throw new InvalidFileError(`no ${kind} is named \`${entry.name}\``);
    }
    hasResolvedNames = true;
    return byName;
  };

  const resolveRepository = (entry: RepositoryRefInFile): RepositoryRef => {
    const { id, name } = resolveNamed(entry, repositories, "repository");
    return { id, name };
  };
  const resolveTeam = (entry: TeamRefInFile): TeamRef => {
    const { id, name } = resolveNamed(entry, teams, "team");
    return { id, name };
  };
  const resolveUser = (entry: UserRefInFile): UserRef => {
    if (entry.id !== undefined) {
      const byId = users.byId.get(entry.id);
      if (!byId) {
        throw new InvalidFileError(
          `no account has the id ${entry.id} (\`${entry.login}\`)`,
        );
      }
      if (byId.login !== entry.login) hasResolvedNames = true;
      return { id: byId.id, login: byId.login };
    }
    const byLogin = users.byName.get(entry.login.toLowerCase());
    if (!byLogin) {
      throw new InvalidFileError(`no account has the login \`${entry.login}\``);
    }
    hasResolvedNames = true;
    return { id: byLogin.id, login: byLogin.login };
  };

  try {
    const options: AccountOptions = {
      autoAssignToCreator: file.autoAssignToCreator,
      cleanTitle: file.cleanTitle,
      lintPullRequestTitleWithConventionalCommit: Array.isArray(
        file.lintPullRequestTitleWithConventionalCommit,
      )
        ? file.lintPullRequestTitleWithConventionalCommit.map(resolveRepository)
        : file.lintPullRequestTitleWithConventionalCommit,
      requiresReviewRequest: file.requiresReviewRequest,
      labels: file.labels ?? storedLabels,
      prDefaultOptions: file.prDefaultOptions,
      ignoredRepositories: file.ignoredRepositories,
      autoReviewers: file.autoReviewers.map(resolveUser),
      disableAutoMerge: file.disableAutoMerge,
      autoMergeRenovateWithSkipCi: file.autoMergeRenovateWithSkipCi,
      disableBypassMergeFor: file.disableBypassMergeFor,
      checksAllowedToFail: file.checksAllowedToFail,
      onlyEnforceProgressWhenAutomergeEnabled:
        file.onlyEnforceProgressWhenAutomergeEnabled,
      experimentalFeatures: file.experimentalFeatures,
      botUsers: file.botUsers.map(resolveUser),
      trustedApprovalApps: file.trustedApprovalApps.map(resolveUser),
      defaultDmSettings: file.defaultDmSettings,
      requireDescription: file.requireDescription,
      suggestBranchName: file.suggestBranchName,
    };
    if (file.titleTicket) options.titleTicket = file.titleTicket;
    if (file.allowedBaseBranches) {
      options.allowedBaseBranches = file.allowedBaseBranches;
    }
    if (file.publicHolidays) options.publicHolidays = file.publicHolidays;
    if (file.restrictAutoMergeTo) {
      options.restrictAutoMergeTo = file.restrictAutoMergeTo.map(resolveUser);
    }
    if (file.warnOnForcePushAfterReviewStarted) {
      options.warnOnForcePushAfterReviewStarted =
        file.warnOnForcePushAfterReviewStarted;
    }
    if (file.approveOnLabel) {
      options.approveOnLabel = file.approveOnLabel.map(
        ({
          labelNames,
          repositories,
          commitAuthorsTeams,
          slackChannelOnMerge,
        }) => {
          const rule: ApproveOnLabel = {
            labelNames,
            repositories: repositories.map(resolveRepository),
          };
          if (commitAuthorsTeams) {
            rule.commitAuthorsTeams = commitAuthorsTeams.map(resolveTeam);
          }
          if (slackChannelOnMerge) {
            rule.slackChannelOnMerge = slackChannelOnMerge;
          }
          return rule;
        },
      );
    }
    if (file.autoApproveLabel) {
      const { authors, allowedFiles } = file.autoApproveLabel;
      options.autoApproveLabel = { authors: authors.map(resolveUser) };
      if (allowedFiles) options.autoApproveLabel.allowedFiles = allowedFiles;
    }
    return { resolved: true, options, hasResolvedNames };
  } catch (error) {
    if (error instanceof InvalidFileError) {
      return { resolved: false, reason: error.message };
    }
    throw error;
  }
};
