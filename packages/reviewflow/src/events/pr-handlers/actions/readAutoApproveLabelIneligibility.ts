import { posix } from "node:path";
import type { AutoApproveLabel } from "@reviewflow/core";
import type { EventsWithRepository } from "../../../context/repoContext";
import { isThisBotLogin } from "../../../utils/github/isBotUser.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import type {
  HeadRefActivity,
  PackageJson,
} from "./utils/autoApproveLabelChanges.ts";
import {
  DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES,
  collectRuntimeDependencyNames,
  getCommitsIneligibilityReason,
  getFilesIneligibilityReason,
  getHeadRefActivitiesIneligibilityReason,
  getPackageJsonIneligibilityReason,
  isTargetingDefaultBranch,
} from "./utils/autoApproveLabelChanges.ts";

/** the compare api returns at most this many files, without paginating them */
const COMPARE_MAX_FILES = 300;

/** renovate resets its branch on every update, which ends the pushes to read */
const HEAD_REF_MAX_ACTIVITIES = 100;

const readHeadRefActivities = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  headRef: string,
): Promise<HeadRefActivity[]> => {
  const { data: activities } = await context.octokit.rest.repos.listActivities(
    context.repo({
      ref: `refs/heads/${headRef}`,
      per_page: HEAD_REF_MAX_ACTIVITIES,
    }),
  );
  return activities.map((activity) => ({
    activityType: activity.activity_type,
    actorLogin: activity.actor?.login,
    after: activity.after,
  }));
};

const isPackageJsonPath = (path: string): boolean =>
  posix.basename(path) === "package.json" &&
  !path.split("/").includes("node_modules");

const readPackageJson = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  path: string,
  ref: string,
): Promise<PackageJson> => {
  const { data } = await context.octokit.rest.repos.getContent(
    context.repo({ path, ref }),
  );
  if (Array.isArray(data) || data.type !== "file") {
    throw new Error(`${path} is not a file at ${ref}`);
  }
  return JSON.parse(
    Buffer.from(data.content, "base64").toString("utf8"),
  ) as PackageJson;
};

const readRepositoryPackageJsons = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  ref: string,
): Promise<Map<string, PackageJson> | null> => {
  const { data: tree } = await context.octokit.rest.git.getTree(
    context.repo({ tree_sha: ref, recursive: "true" }),
  );
  if (tree.truncated) return null;
  const paths = tree.tree
    .filter((entry) => entry.type === "blob" && entry.path !== undefined)
    .map((entry) => entry.path)
    .filter(isPackageJsonPath);
  const packageJsons = await Promise.all(
    paths.map((path) => readPackageJson(context, path, ref)),
  );
  return new Map(paths.map((path, index) => [path, packageJsons[index]!]));
};

interface ReadAutoApproveLabelIneligibilityReasonParams<
  Name extends EventsWithRepository,
> {
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  config: AutoApproveLabel;
}

const readIneligibilityReason = async <Name extends EventsWithRepository>({
  context,
  pullRequest,
  config,
}: ReadAutoApproveLabelIneligibilityReasonParams<Name>): Promise<
  string | null
> => {
  const { authors } = config;
  const authorLogin = pullRequest.user?.login;
  if (!authorLogin || !authors.includes(authorLogin)) {
    return "the pull request was not opened by an author the label approves";
  }
  if (!isTargetingDefaultBranch(pullRequest.base)) {
    return "the pull request does not target the default branch";
  }
  // another of `authors` is someone else on this pull request
  const pullRequestAuthors = [authorLogin];

  const { data: comparison } =
    await context.octokit.rest.repos.compareCommitsWithBasehead(
      context.repo({
        basehead: `${pullRequest.base.sha}...${pullRequest.head.sha}`,
        per_page: 100,
      }),
    );
  const files = comparison.files ?? [];
  if (
    comparison.commits.length < comparison.total_commits ||
    files.length >= COMPARE_MAX_FILES
  ) {
    return "too many commits or files to check";
  }

  const commitsReason = getCommitsIneligibilityReason({
    commits: comparison.commits.map((commit) => ({
      authorLogin: commit.author?.login,
      committerLogin: commit.committer?.login,
      isVerified: commit.commit.verification?.verified === true,
      isMerge: commit.parents.length > 1,
    })),
    authors: pullRequestAuthors,
    isThisBotLogin,
  });
  if (commitsReason) return commitsReason;

  const headRefActivitiesReason = getHeadRefActivitiesIneligibilityReason({
    activities: await readHeadRefActivities(context, pullRequest.head.ref),
    headSha: pullRequest.head.sha,
    authors: pullRequestAuthors,
    isThisBotLogin,
  });
  if (headRefActivitiesReason) return headRefActivitiesReason;

  const filesReason = getFilesIneligibilityReason(
    files.map((file) => ({
      filename: file.filename,
      previousFilename: file.previous_filename,
    })),
    config.allowedFiles ?? DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES,
  );
  if (filesReason) return filesReason;

  const changedPackageJsonFiles = files.filter((file) =>
    isPackageJsonPath(file.filename),
  );
  if (changedPackageJsonFiles.length === 0) return null;
  const addedOrRemoved = changedPackageJsonFiles.find(
    (file) => file.status !== "modified",
  );
  if (addedOrRemoved) {
    return `\`${addedOrRemoved.filename}\` is ${addedOrRemoved.status}`;
  }

  const headPackageJsons = await readRepositoryPackageJsons(
    context,
    pullRequest.head.sha,
  );
  if (!headPackageJsons) return "too many files to find every package.json";
  const runtimeDependencyNames = collectRuntimeDependencyNames([
    ...headPackageJsons.values(),
  ]);
  const mergeBaseSha = comparison.merge_base_commit.sha;

  for (const { filename } of changedPackageJsonFiles) {
    const head = headPackageJsons.get(filename);
    if (!head) return `\`${filename}\` could not be read`;
    const reason = getPackageJsonIneligibilityReason({
      path: filename,
      base: await readPackageJson(context, filename, mergeBaseSha),
      head,
      runtimeDependencyNames,
    });
    if (reason) return reason;
  }
  return null;
};

/**
 * Why the auto-approve label cannot approve the head commit of the pull
 * request under the `autoApproveLabel` config, or `null` when it can. A
 * failure to read the changes is a reason: the bot then waits for a human
 * review until the next event checks them again.
 */
export const readAutoApproveLabelIneligibilityReason = async <
  Name extends EventsWithRepository,
>(
  params: ReadAutoApproveLabelIneligibilityReasonParams<Name>,
): Promise<string | null> => {
  try {
    return await readIneligibilityReason(params);
  } catch (error) {
    params.context.log.error(
      {
        ...params.context.repo({ issue_number: params.pullRequest.number }),
        err: error,
      },
      "readAutoApproveLabelIneligibilityReason: could not check the changes",
    );
    return "the changes could not be checked";
  }
};
