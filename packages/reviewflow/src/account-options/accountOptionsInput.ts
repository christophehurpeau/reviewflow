import type {
  AccountOptions,
  AccountOptionsFile,
  RepositoryRef,
  RepositoryRefInFile,
  TeamRef,
  TeamRefInFile,
  UserRef,
  UserRefInFile,
} from "@reviewflow/modules";
import { parseAccountOptionsFile } from "@reviewflow/modules";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import type { AccountOptionsOctokit } from "./syncRepositoryGithub.ts";

export type ParseAccountOptionsInputResult =
  | { valid: true; input: AccountOptionsFile }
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
  return result.valid
    ? { valid: true, input: result.file }
    : { valid: false, reason: result.reason };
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

const resolveAuthors = (
  octokit: AccountOptionsOctokit,
  authors: UserRefInFile[],
): Promise<UserRef[]> =>
  Promise.all(
    authors.map((author) =>
      author.id === undefined
        ? lookUpLogin(octokit, author.login)
        : Promise.resolve({ id: author.id, login: author.login }),
    ),
  );

/**
 * Repositories and teams come with their id, checked by the webapp server
 * against the account's. An author may come as a login only: GitHub gives its
 * id, and an unknown login refuses the save.
 */
export const resolveAccountOptionsInput = async (
  octokit: AccountOptionsOctokit,
  input: AccountOptionsFile,
): Promise<AccountOptions> => {
  const options: AccountOptions = {
    autoAssignToCreator: input.autoAssignToCreator,
    cleanTitle: input.cleanTitle,
    lintPullRequestTitleWithConventionalCommit: Array.isArray(
      input.lintPullRequestTitleWithConventionalCommit,
    )
      ? input.lintPullRequestTitleWithConventionalCommit.map(readRepository)
      : input.lintPullRequestTitleWithConventionalCommit,
    requiresReviewRequest: input.requiresReviewRequest,
  };
  if (input.approveOnLabel) {
    const { labelNames, repositories, commitAuthorsTeams } =
      input.approveOnLabel;
    options.approveOnLabel = {
      labelNames,
      repositories: repositories.map(readRepository),
    };
    if (commitAuthorsTeams) {
      options.approveOnLabel.commitAuthorsTeams =
        commitAuthorsTeams.map(readTeam);
    }
  }
  if (input.autoApproveLabel) {
    const { authors, allowedFiles } = input.autoApproveLabel;
    options.autoApproveLabel = {
      authors: await resolveAuthors(octokit, authors),
    };
    if (allowedFiles) options.autoApproveLabel.allowedFiles = allowedFiles;
  }
  return options;
};
