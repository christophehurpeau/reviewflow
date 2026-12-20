import type {
  AccountLabels,
  LabelDefinition,
  LabelRole,
} from "./AccountLabels.ts";
import { checkAccountLabels, isLabelRole } from "./AccountLabels.ts";
import type {
  AccountOptions,
  ApproveOnLabel,
  AutoApproveLabel,
  PullRequestDefaultOptions,
  RepositoryRef,
  TeamRef,
  UserRef,
} from "./AccountOptions.ts";
import { defaultAccountOptions } from "./AccountOptions.ts";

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
}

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

const readArray = <T>(
  value: unknown,
  path: string,
  readItem: (item: unknown, itemPath: string) => T,
): T[] => {
  if (!Array.isArray(value)) {
    throw new InvalidFileError(`\`${path}\` must be an array`);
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
  if (Array.isArray(value)) return readArray(value, path, readNamedRef);
  throw new InvalidFileError(
    `\`${path}\` must be true, false or a list of repositories`,
  );
};

const readApproveOnLabelRule = (
  value: unknown,
  path: string,
): ApproveOnLabelInFile => {
  const object = readObject(value, path, [
    "labelNames",
    "repositories",
    "commitAuthorsTeams",
  ]);
  const approveOnLabel: ApproveOnLabelInFile = {
    labelNames: readArray(
      object.labelNames,
      `${path}.labelNames`,
      readNonEmptyString,
    ),
    repositories: readArray(
      object.repositories,
      `${path}.repositories`,
      readNamedRef,
    ),
  };
  if (object.commitAuthorsTeams !== undefined) {
    approveOnLabel.commitAuthorsTeams = readArray(
      object.commitAuthorsTeams,
      `${path}.commitAuthorsTeams`,
      readNamedRef,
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
      readNonEmptyString,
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

const ACCOUNT_OPTIONS_KEYS = [
  "autoAssignToCreator",
  "cleanTitle",
  "lintPullRequestTitleWithConventionalCommit",
  "requiresReviewRequest",
  "approveOnLabel",
  "autoApproveLabel",
  "labels",
  "prDefaultOptions",
] as const satisfies readonly (keyof AccountOptions)[];

const readAccountOptionsFile = (value: unknown): AccountOptionsFile => {
  const object = readObject(value, "", ACCOUNT_OPTIONS_KEYS);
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
  };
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

/** every key written, in the order of the model, so that a diff stays minimal */
export const serializeAccountOptionsFile = (
  options: AccountOptions,
): string => {
  const { approveOnLabel, autoApproveLabel } = options;
  const file: Omit<AccountOptions, "labels" | "prDefaultOptions"> &
    Partial<Pick<AccountOptions, "labels" | "prDefaultOptions">> = {
    autoAssignToCreator: options.autoAssignToCreator,
    cleanTitle: options.cleanTitle,
    lintPullRequestTitleWithConventionalCommit: Array.isArray(
      options.lintPullRequestTitleWithConventionalCommit,
    )
      ? options.lintPullRequestTitleWithConventionalCommit.map(
          ({ id, name }) => ({
            id,
            name,
          }),
        )
      : options.lintPullRequestTitleWithConventionalCommit,
    requiresReviewRequest: options.requiresReviewRequest,
  };
  if (approveOnLabel) {
    file.approveOnLabel = approveOnLabel.map(serializeApproveOnLabelRule);
  }
  if (autoApproveLabel) {
    const serialized: AutoApproveLabel = {
      authors: autoApproveLabel.authors.map(({ id, login }) => ({ id, login })),
    };
    if (autoApproveLabel.allowedFiles) {
      serialized.allowedFiles = autoApproveLabel.allowedFiles;
    }
    file.autoApproveLabel = serialized;
  }
  file.labels = serializeLabels(options.labels);
  const { autoMerge, autoMergeWithSkipCi, deleteAfterMerge } =
    options.prDefaultOptions;
  file.prDefaultOptions = { autoMerge, autoMergeWithSkipCi, deleteAfterMerge };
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

const isSameName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase();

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

  const resolveNamed = <Ref extends RepositoryRef | TeamRef>(
    entry: WithOptionalId<Ref>,
    knownRefs: Ref[],
    kind: string,
  ): Ref => {
    if (entry.id !== undefined) {
      const byId = knownRefs.find(({ id }) => id === entry.id);
      if (!byId) {
        throw new InvalidFileError(
          `${kind} ${entry.id} (\`${entry.name}\`) is not one of the account`,
        );
      }
      return byId;
    }
    const byName = knownRefs.find(({ name }) => isSameName(name, entry.name));
    if (!byName) {
      throw new InvalidFileError(`no ${kind} is named \`${entry.name}\``);
    }
    hasResolvedNames = true;
    return byName;
  };

  const resolveRepository = (entry: RepositoryRefInFile): RepositoryRef => {
    const { id, name } = resolveNamed(entry, known.repositories, "repository");
    return { id, name };
  };
  const resolveTeam = (entry: TeamRefInFile): TeamRef => {
    const { id, name } = resolveNamed(entry, known.teams, "team");
    return { id, name };
  };
  const resolveUser = (entry: UserRefInFile): UserRef => {
    if (entry.id !== undefined) {
      const byId = known.users.find(({ id }) => id === entry.id);
      if (!byId) {
        throw new InvalidFileError(
          `no account has the id ${entry.id} (\`${entry.login}\`)`,
        );
      }
      if (byId.login !== entry.login) hasResolvedNames = true;
      return { id: byId.id, login: byId.login };
    }
    const byLogin = known.users.find(({ login }) =>
      isSameName(login, entry.login),
    );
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
    };
    if (file.approveOnLabel) {
      options.approveOnLabel = file.approveOnLabel.map(
        ({ labelNames, repositories, commitAuthorsTeams }) => {
          const rule: ApproveOnLabel = {
            labelNames,
            repositories: repositories.map(resolveRepository),
          };
          if (commitAuthorsTeams) {
            rule.commitAuthorsTeams = commitAuthorsTeams.map(resolveTeam);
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
