import { ACCOUNT_OPTIONS_FILE_PATH } from "@reviewflow/modules";
import type { OrgMembershipOctokit } from "../utils/github/readOrgMemberRole.ts";
import type {
  AccountOptionsOctokit,
  GithubAccountByIdOctokit,
  RepositoryParams,
  SyncRepositoryOnGithub,
} from "./syncRepositoryGithub.ts";
import { isNotFound, toParams } from "./syncRepositoryGithub.ts";

export interface SyncRepositoryPushOctokit
  extends OrgMembershipOctokit, GithubAccountByIdOctokit {
  rest: OrgMembershipOctokit["rest"] &
    AccountOptionsOctokit["rest"] & {
      repos: AccountOptionsOctokit["rest"]["repos"] & {
        compareCommitsWithBasehead: (
          params: RepositoryParams & { basehead: string },
        ) => Promise<{
          data: {
            files?: { filename: string; previous_filename?: string }[];
          };
        }>;
      };
      git: {
        getRef: (
          params: RepositoryParams & { ref: string },
        ) => Promise<{ data: { object: { sha: string } } }>;
      };
    };
}

/** GitHub lists at most this many files of a comparison */
const COMPARE_FILES_LIMIT = 300;

const isNullSha = (sha: string): boolean => /^0+$/.test(sha);

interface PushedCommits {
  before: string;
  after: string;
  forced: boolean;
}

/**
 * Compares the files of the push rather than its commits, which GitHub caps.
 * When the comparison cannot tell, the push counts as touching the file: the
 * blob at `after` is compared next anyway. A force push does too, since
 * `before...after` diffs from their merge base and misses a dropped change.
 */
export const pushTouchesOptionsFile = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
  { before, after, forced }: PushedCommits,
): Promise<boolean> => {
  if (forced || isNullSha(before)) return true;

  const files = await octokit.rest.repos
    .compareCommitsWithBasehead({
      ...toParams(repository),
      basehead: `${before}...${after}`,
    })
    .then(({ data }) => data.files)
    .catch((error: unknown) => {
      if (isNotFound(error)) return undefined;
      throw error;
    });
  if (!files || files.length >= COMPARE_FILES_LIMIT) return true;

  return files.some(
    (file) =>
      file.filename === ACCOUNT_OPTIONS_FILE_PATH ||
      file.previous_filename === ACCOUNT_OPTIONS_FILE_PATH,
  );
};

export type OptionsFileAtCommit =
  | { status: "missing" }
  | { status: "not-a-file" }
  | { status: "file"; blobSha: string; content: string | undefined };

const readFileData = (data: unknown): OptionsFileAtCommit => {
  if (
    typeof data !== "object" ||
    data === null ||
    !("type" in data) ||
    data.type !== "file" ||
    !("sha" in data) ||
    typeof data.sha !== "string"
  ) {
    return { status: "not-a-file" };
  }
  const content =
    "content" in data &&
    typeof data.content === "string" &&
    "encoding" in data &&
    data.encoding === "base64"
      ? Buffer.from(data.content, "base64").toString("utf8")
      : undefined;
  return { status: "file", blobSha: data.sha, content };
};

export const readOptionsFileAtCommit = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
  commitSha: string,
): Promise<OptionsFileAtCommit> => {
  const data = await octokit.rest.repos
    .getContent({
      ...toParams(repository),
      path: ACCOUNT_OPTIONS_FILE_PATH,
      ref: commitSha,
    })
    .then((response) => response.data)
    .catch((error: unknown) => {
      if (isNotFound(error)) return null;
      throw error;
    });
  return data === null ? { status: "missing" } : readFileData(data);
};

export const readDefaultBranchHeadSha = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
): Promise<string> => {
  const { data } = await octokit.rest.git.getRef({
    ...toParams(repository),
    ref: `heads/${repository.defaultBranch}`,
  });
  return data.object.sha;
};
