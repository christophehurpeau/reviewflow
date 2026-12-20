import type { Repository } from "@reviewflow/core";
import type { UserRef } from "@reviewflow/modules";
import { ACCOUNT_OPTIONS_FILE_PATH } from "@reviewflow/modules";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";

const ACCOUNT_OPTIONS_COMMIT_MESSAGE = "chore: update reviewflow options";

interface GithubRepository {
  id: bigint | number;
  name: string;
  private: boolean;
  archived: boolean;
  default_branch: string;
  owner: { id: bigint | number; login: string };
}

// not an interface: octokit's parameters carry an index signature
export type RepositoryParams = Record<"owner" | "repo", string>;

interface GithubAccount {
  id: bigint | number;
  login: string;
}

export interface AccountOptionsOctokit {
  rest: {
    repos: {
      get: (params: RepositoryParams) => Promise<{ data: GithubRepository }>;
      getContent: (
        params: RepositoryParams & { path: string; ref: string },
      ) => Promise<{ data: unknown }>;
      createOrUpdateFileContents: (
        params: RepositoryParams & {
          path: string;
          message: string;
          content: string;
          branch: string;
          sha?: string;
        },
      ) => Promise<{
        data: {
          content?: { sha?: string } | null;
          commit: { sha?: string };
        };
      }>;
      getReadme: (params: RepositoryParams) => Promise<unknown>;
      listCommits: (
        params: RepositoryParams & {
          sha: string;
          path: string;
          per_page: number;
        },
      ) => Promise<{ data: { sha: string }[] }>;
    };
    users: {
      getByUsername: (params: {
        username: string;
      }) => Promise<{ data: GithubAccount }>;
    };
  };
}

/** the sync repository as GitHub has it now */
export interface SyncRepositoryOnGithub {
  id: number;
  owner: string;
  name: string;
  defaultBranch: string;
}

export type ReadSyncRepositoryResult =
  | { eligible: true; repository: SyncRepositoryOnGithub }
  | { eligible: false; reason: string };

const readStatus = (error: unknown): number | undefined =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  typeof error.status === "number"
    ? error.status
    : undefined;

export const isNotFound = (error: unknown): boolean =>
  readStatus(error) === 404;

export interface GithubAccountByIdOctokit {
  request: (
    route: "GET /user/{account_id}",
    params: { account_id: number },
  ) => Promise<{ data: GithubAccount }>;
}

/** `undefined` when GitHub has no account with this id */
export const readGithubAccountById = async (
  octokit: GithubAccountByIdOctokit,
  id: number,
): Promise<UserRef | undefined> => {
  try {
    const { data } = await octokit.request("GET /user/{account_id}", {
      account_id: id,
    });
    return { id: Number(data.id), login: data.login };
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
};

export const toParams = (
  repository: SyncRepositoryOnGithub,
): RepositoryParams => ({
  owner: repository.owner,
  repo: repository.name,
});

/**
 * Reads the repository by its stored full name, kept up to date by the
 * repository events, and checks GitHub still has it under that id: the old
 * name of a renamed repository can be taken by another one.
 */
export const readSyncRepository = async (
  octokit: AccountOptionsOctokit,
  accountId: number,
  repository: Pick<Repository, "_id" | "fullName">,
): Promise<ReadSyncRepositoryResult> => {
  const slashIndex = repository.fullName.indexOf("/");
  const data = await octokit.rest.repos
    .get({
      owner: repository.fullName.slice(0, slashIndex),
      repo: repository.fullName.slice(slashIndex + 1),
    })
    .then((response) => response.data)
    .catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    });

  if (!data || Number(data.id) !== repository._id) {
    return {
      eligible: false,
      reason: `${repository.fullName} no longer exists or reviewflow cannot access it`,
    };
  }
  if (Number(data.owner.id) !== accountId) {
    return {
      eligible: false,
      reason: `${data.owner.login}/${data.name} no longer belongs to the account`,
    };
  }
  if (!data.private) {
    return {
      eligible: false,
      reason: `${data.owner.login}/${data.name} is public`,
    };
  }
  if (data.archived) {
    return {
      eligible: false,
      reason: `${data.owner.login}/${data.name} is archived`,
    };
  }
  return {
    eligible: true,
    repository: {
      id: repository._id,
      owner: data.owner.login,
      name: data.name,
      defaultBranch: data.default_branch,
    },
  };
};

const readFileSha = (data: unknown): string | undefined => {
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return undefined;
  }
  if (!("type" in data) || data.type !== "file") return undefined;
  return "sha" in data && typeof data.sha === "string" ? data.sha : undefined;
};

/** `null` when the default branch has no `reviewflow.json` */
export const readOptionsFileBlobSha = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
): Promise<string | null> => {
  const data = await octokit.rest.repos
    .getContent({
      ...toParams(repository),
      path: ACCOUNT_OPTIONS_FILE_PATH,
      ref: repository.defaultBranch,
    })
    .then((response) => response.data)
    .catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    });
  if (data === null) return null;

  const sha = readFileSha(data);
  if (!sha) {
    throw new AccountOptionsWriteRefusalError(
      409,
      `${ACCOUNT_OPTIONS_FILE_PATH} is not a file in ${repository.owner}/${repository.name}`,
    );
  }
  return sha;
};

/** the last commit of the default branch that changed `reviewflow.json` */
export const readOptionsFileCommitSha = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
): Promise<string | undefined> => {
  const { data } = await octokit.rest.repos.listCommits({
    ...toParams(repository),
    sha: repository.defaultBranch,
    path: ACCOUNT_OPTIONS_FILE_PATH,
    per_page: 1,
  });
  return data[0]?.sha;
};

export type CommitOptionsFileResult =
  | { committed: true; blobSha: string; commitSha: string }
  | { committed: false; reason: string };

/** GitHub's answers to a file changed meanwhile or a protected branch */
const isRefusedCommit = (error: unknown): boolean => {
  const status = readStatus(error);
  return status === 409 || status === 422;
};

interface CommitOptionsFileParams {
  content: string;
  blobSha: string;
  /** the blob the file must have for the commit to apply, `null`: no file */
  expectedBlobSha: string | null;
}

export const commitOptionsFile = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
  { content, blobSha, expectedBlobSha }: CommitOptionsFileParams,
): Promise<CommitOptionsFileResult> => {
  try {
    const { data } = await octokit.rest.repos.createOrUpdateFileContents({
      ...toParams(repository),
      path: ACCOUNT_OPTIONS_FILE_PATH,
      message: ACCOUNT_OPTIONS_COMMIT_MESSAGE,
      content: Buffer.from(content).toString("base64"),
      branch: repository.defaultBranch,
      ...(expectedBlobSha === null ? {} : { sha: expectedBlobSha }),
    });
    if (!data.commit.sha) {
      throw new Error("GitHub answered the commit without its sha");
    }
    return {
      committed: true,
      blobSha: data.content?.sha ?? blobSha,
      commitSha: data.commit.sha,
    };
  } catch (error) {
    if (isRefusedCommit(error)) {
      return {
        committed: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    throw error;
  }
};

const README_PATH = "README.md";
/** beside a readme of the account's own, which the bot leaves alone */
const OPTIONS_README_PATH = "reviewflow.md";
const README_COMMIT_MESSAGE = "docs: explain the reviewflow options";

const resolvesToFalseOnNotFound = (
  request: Promise<unknown>,
): Promise<boolean> =>
  request.then(
    () => true,
    (error: unknown) => {
      if (isNotFound(error)) return false;
      throw error;
    },
  );

/** `undefined`: the repository has a readme and a `reviewflow.md` already */
const readReadmePathToCreate = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
): Promise<string | undefined> => {
  const hasReadme = await resolvesToFalseOnNotFound(
    octokit.rest.repos.getReadme(toParams(repository)),
  );
  if (!hasReadme) return README_PATH;
  const hasOptionsReadme = await resolvesToFalseOnNotFound(
    octokit.rest.repos.getContent({
      ...toParams(repository),
      path: OPTIONS_README_PATH,
      ref: repository.defaultBranch,
    }),
  );
  return hasOptionsReadme ? undefined : OPTIONS_README_PATH;
};

/**
 * Commits `content`, which links the documentation of the options, as
 * `README.md` when the repository has no readme, or else as `reviewflow.md`.
 * An existing file is never replaced.
 */
export const commitSyncRepositoryReadme = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
  content: string,
): Promise<void> => {
  const path = await readReadmePathToCreate(octokit, repository);
  if (!path) return;
  await octokit.rest.repos.createOrUpdateFileContents({
    ...toParams(repository),
    path,
    message: README_COMMIT_MESSAGE,
    content: Buffer.from(content).toString("base64"),
    branch: repository.defaultBranch,
  });
};
