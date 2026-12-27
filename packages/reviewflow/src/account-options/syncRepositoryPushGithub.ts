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
  graphql: <T>(query: string, parameters: Record<string, string>) => Promise<T>;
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

export type OptionsFileTouch = "touched" | "undetermined" | "untouched";

/**
 * Compares the files of the push rather than its commits, which GitHub caps.
 * A force push is undetermined, since `before...after` diffs from their merge
 * base and misses a dropped change.
 */
export const readOptionsFileTouch = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
  { before, after, forced }: PushedCommits,
): Promise<OptionsFileTouch> => {
  if (forced || isNullSha(before)) return "undetermined";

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
  const isTouched = files?.some(
    (file) =>
      file.filename === ACCOUNT_OPTIONS_FILE_PATH ||
      file.previous_filename === ACCOUNT_OPTIONS_FILE_PATH,
  );
  if (isTouched) return "touched";
  return !files || files.length >= COMPARE_FILES_LIMIT
    ? "undetermined"
    : "untouched";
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

/**
 * Whether the push itself changed the file, for a push whose comparison could
 * not tell. `false` when the file before it cannot be read: someone else may
 * have changed it.
 */
export const isOptionsFileChangedSince = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
  { before, file }: { before: string; file: OptionsFileAtCommit },
): Promise<boolean> => {
  if (isNullSha(before)) return false;
  const previousFile = await readOptionsFileAtCommit(
    octokit,
    repository,
    before,
  );
  if (previousFile.status !== "file") return false;
  return file.status !== "file" || file.blobSha !== previousFile.blobSha;
};

const mergedPullRequestsQuery = `
  query ($owner: String!, $repo: String!, $sha: GitObjectID!) {
    repository(owner: $owner, name: $repo) {
      object(oid: $sha) {
        ... on Commit {
          associatedPullRequests(first: 20) {
            nodes {
              number
              mergeCommit {
                oid
              }
              timelineItems(
                last: 1
                itemTypes: [
                  AUTO_MERGE_ENABLED_EVENT
                  AUTO_SQUASH_ENABLED_EVENT
                  AUTO_REBASE_ENABLED_EVENT
                  AUTO_MERGE_DISABLED_EVENT
                ]
              ) {
                nodes {
                  __typename
                }
              }
            }
          }
        }
      }
    }
  }
`;

interface MergedPullRequestsQueryResult {
  repository: {
    object: {
      associatedPullRequests?: {
        nodes: {
          number: number;
          mergeCommit: { oid: string } | null;
          timelineItems: { nodes: { __typename: string }[] };
        }[];
      };
    } | null;
  } | null;
}

/**
 * The pull request GitHub merged as `commitSha` by itself: its push names who
 * enabled auto-merge, whoever pushed to the pull request since.
 */
export const readAutoMergedPullRequestNumber = async (
  octokit: SyncRepositoryPushOctokit,
  repository: SyncRepositoryOnGithub,
  commitSha: string,
): Promise<number | undefined> => {
  const result = await octokit.graphql<MergedPullRequestsQueryResult>(
    mergedPullRequestsQuery,
    { ...toParams(repository), sha: commitSha },
  );
  const pullRequests =
    result.repository?.object?.associatedPullRequests?.nodes ?? [];
  return pullRequests.find(({ mergeCommit, timelineItems }) => {
    const lastEvent = timelineItems.nodes.at(-1);
    return (
      mergeCommit?.oid === commitSha &&
      lastEvent !== undefined &&
      lastEvent.__typename !== "AutoMergeDisabledEvent"
    );
  })?.number;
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
