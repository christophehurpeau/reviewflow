import type {
  AccountOptions,
  AccountOptionsFile,
  ApproveOnLabel,
  ApproveOnLabelInFile,
  RepositoryRef,
  RepositoryRefInFile,
  TeamRef,
  TeamRefInFile,
  UserRef,
  UserRefInFile,
} from "@reviewflow/modules";
import { parseAccountOptionsFile } from "@reviewflow/modules";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import type {
  AccountOptionsOctokit,
  GithubAccountByIdOctokit,
} from "./syncRepositoryGithub.ts";
import { readGithubAccountById } from "./syncRepositoryGithub.ts";

type AccountOptionsInputFile = AccountOptionsFile &
  Pick<AccountOptions, "labels">;

export type ParseAccountOptionsInputResult =
  | { valid: true; input: AccountOptionsInputFile }
  | { valid: false; reason: string };

/**
 * Checks the options sent to the internal api with the rules of the synced
 * file, which also lets an author be sent as a login only.
 */
export const parseAccountOptionsInput = (
  value: unknown,
): ParseAccountOptionsInputResult => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { valid: false, reason: "options must be an object" };
  }
  const result = parseAccountOptionsFile(JSON.stringify(value));
  if (!result.valid) return { valid: false, reason: result.reason };
  const { labels, ...input } = result.file;
  // the webapp sends the whole options: a file may leave the labels out, not it
  if (!labels) return { valid: false, reason: "`labels` is required" };
  return { valid: true, input: { ...input, labels } };
};

const requireId = (
  entry: RepositoryRefInFile | TeamRefInFile,
  kind: "repository" | "team",
): { id: number; name: string } => {
  if (entry.id === undefined) {
    throw new AccountOptionsWriteRefusalError(
      400,
      `The ${kind} \`${entry.name}\` has no id`,
    );
  }
  return { id: entry.id, name: entry.name };
};

const readRepository = (entry: RepositoryRefInFile): RepositoryRef =>
  requireId(entry, "repository");
const readTeam = (entry: TeamRefInFile): TeamRef => requireId(entry, "team");

const readApproveOnLabelRule = ({
  labelNames,
  repositories,
  commitAuthorsTeams,
  slackChannelOnMerge,
}: ApproveOnLabelInFile): ApproveOnLabel => {
  const rule: ApproveOnLabel = {
    labelNames,
    repositories: repositories.map(readRepository),
  };
  if (commitAuthorsTeams) {
    rule.commitAuthorsTeams = commitAuthorsTeams.map(readTeam);
  }
  if (slackChannelOnMerge) rule.slackChannelOnMerge = slackChannelOnMerge;
  return rule;
};

const lookUpLogin = async (
  octokit: AccountOptionsOctokit,
  login: string,
): Promise<UserRef> => {
  try {
    const { data } = await octokit.rest.users.getByUsername({
      username: login,
    });
    return { id: Number(data.id), login: data.login };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 404
    ) {
      throw new AccountOptionsWriteRefusalError(
        400,
        `No GitHub account has the login \`${login}\``,
      );
    }
    throw error;
  }
};

type AuthorsOctokit = AccountOptionsOctokit & GithubAccountByIdOctokit;

const lookUpId = async (
  octokit: GithubAccountByIdOctokit,
  { id, login }: UserRef,
): Promise<UserRef> => {
  const account = await readGithubAccountById(octokit, id);
  if (!account) {
    throw new AccountOptionsWriteRefusalError(
      400,
      `No GitHub account has the id ${id} (\`${login}\`)`,
    );
  }
  return account;
};

type ResolveAuthors = (authors: UserRefInFile[]) => Promise<UserRef[]>;

/** an account named by several options is read once */
const createResolveAuthors = (octokit: AuthorsOctokit): ResolveAuthors => {
  const accounts = new Map<number | string, Promise<UserRef>>();

  const resolveAuthor = ({ id, login }: UserRefInFile): Promise<UserRef> => {
    const key = id ?? login.toLowerCase();
    const known = accounts.get(key);
    if (known) return known;
    const account =
      id === undefined
        ? lookUpLogin(octokit, login)
        : lookUpId(octokit, { id, login });
    accounts.set(key, account);
    return account;
  };

  return (authors) => Promise.all(authors.map(resolveAuthor));
};

/**
 * Repositories and teams come with their id, checked by the webapp server
 * against the account's. A GitHub account's login is read from GitHub, by its
 * id when it has one, the sent login being only display: an unknown id or
 * login refuses the save.
 */
export const resolveAccountOptionsInput = async (
  octokit: AuthorsOctokit,
  input: AccountOptionsInputFile,
): Promise<AccountOptions> => {
  const resolveAuthors = createResolveAuthors(octokit);
  const options: AccountOptions = {
    autoAssignToCreator: input.autoAssignToCreator,
    cleanTitle: input.cleanTitle,
    lintPullRequestTitleWithConventionalCommit: Array.isArray(
      input.lintPullRequestTitleWithConventionalCommit,
    )
      ? input.lintPullRequestTitleWithConventionalCommit.map(readRepository)
      : input.lintPullRequestTitleWithConventionalCommit,
    requiresReviewRequest: input.requiresReviewRequest,
    labels: input.labels,
    prDefaultOptions: input.prDefaultOptions,
    ignoredRepositories: input.ignoredRepositories,
    autoReviewers: await resolveAuthors(input.autoReviewers),
    disableAutoMerge: input.disableAutoMerge,
    autoMergeRenovateWithSkipCi: input.autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: input.disableBypassMergeFor,
    checksAllowedToFail: input.checksAllowedToFail,
    onlyEnforceProgressWhenAutomergeEnabled:
      input.onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: input.experimentalFeatures,
    botUsers: await resolveAuthors(input.botUsers),
    trustedApprovalApps: await resolveAuthors(input.trustedApprovalApps),
    defaultDmSettings: input.defaultDmSettings,
    requireDescription: input.requireDescription,
    suggestBranchName: input.suggestBranchName,
  };
  if (input.titleTicket) options.titleTicket = input.titleTicket;
  if (input.allowedBaseBranches) {
    options.allowedBaseBranches = input.allowedBaseBranches;
  }
  if (input.publicHolidays) options.publicHolidays = input.publicHolidays;
  if (input.restrictAutoMergeTo) {
    options.restrictAutoMergeTo = await resolveAuthors(
      input.restrictAutoMergeTo,
    );
  }
  if (input.warnOnForcePushAfterReviewStarted) {
    options.warnOnForcePushAfterReviewStarted =
      input.warnOnForcePushAfterReviewStarted;
  }
  if (input.approveOnLabel) {
    options.approveOnLabel = input.approveOnLabel.map(readApproveOnLabelRule);
  }
  if (input.autoApproveLabel) {
    const { authors, allowedFiles } = input.autoApproveLabel;
    options.autoApproveLabel = {
      authors: await resolveAuthors(authors),
    };
    if (allowedFiles) options.autoApproveLabel.allowedFiles = allowedFiles;
  }
  return options;
};
