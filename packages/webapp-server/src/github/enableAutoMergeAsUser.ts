import type { ReviewflowPr } from "@reviewflow/core";
import { ResourcesServerError } from "liwi-resources-server";
import { Logger } from "nightingale-logger";
import type { GithubRefusalMessages } from "./githubAsUser.ts";
import {
  createApi,
  isGithubError,
  prTarget,
  toResourcesServerError,
} from "./githubAsUser.ts";

const logger = new Logger("reviewflow:webapp-server:enableAutoMergeAsUser");

/** reviewflow squashes: its commit message is a squash commit's */
const enableAutoMergeMutation = `mutation EnableAutoMerge($id: ID!, $commitHeadline: String!, $commitBody: String!, $expectedHeadOid: GitObjectID!) {
  enablePullRequestAutoMerge(input: { pullRequestId: $id, mergeMethod: SQUASH, commitHeadline: $commitHeadline, commitBody: $commitBody, expectedHeadOid: $expectedHeadOid }) { clientMutationId }
}`;

const autoMergeRefusalMessages: GithubRefusalMessages = {
  refused: "Github refused the auto-merge",
  notAccepted: "Github could not enable the auto-merge",
  failed: "Could not enable the auto-merge on github",
};

interface GraphqlRefusal {
  errors: { type?: string; message: string }[];
}

/** answered 200 with errors, so it carries no status */
const isGraphqlRefusal = (error: unknown): error is GraphqlRefusal =>
  error instanceof Error &&
  error.name === "GraphqlResponseError" &&
  Array.isArray((error as { errors?: unknown }).errors);

const toGraphqlResourcesServerError = ({
  errors,
}: GraphqlRefusal): ResourcesServerError => {
  const messages = errors.map(({ message }) => message);
  if (messages.some((message) => message.includes("is in clean status"))) {
    return new ResourcesServerError(
      "BAD_REQUEST",
      "This pull request can be merged right away: merge it on github",
    );
  }
  if (errors.some(({ type }) => type === "NOT_FOUND")) {
    return new ResourcesServerError(
      "NOT_FOUND",
      "This pull request is not visible with your github account",
    );
  }
  const githubMessage = messages.join("; ");
  if (errors.some(({ type }) => type === "FORBIDDEN")) {
    return new ResourcesServerError(
      "FORBIDDEN",
      githubMessage || autoMergeRefusalMessages.refused,
    );
  }
  return new ResourcesServerError(
    "BAD_REQUEST",
    githubMessage || autoMergeRefusalMessages.notAccepted,
  );
};

export const createHeadMovedError = (): ResourcesServerError =>
  new ResourcesServerError(
    "BAD_REQUEST",
    "New commits were pushed to this pull request, check them before trying again",
  );

export interface AutoMergeCommitMessage {
  title: string;
  body: string;
}

export interface EnableAutoMergeAsUserOptions {
  commitMessage: AutoMergeCommitMessage;
  /** the head the user saw, `null` when reviewflow did not know it either */
  headSha: string | null;
  labelToAdd?: string;
}

/**
 * Enables github's auto-merge as the logged in user, never as the reviewflow
 * app: github then merges in their name, which is what their merge-by setting
 * asks for, and the commit message is the one reviewflow would write, so
 * reviewflow leaves the auto-merge as it is.
 *
 * A label the message depends on is added before the auto-merge, so that
 * reviewflow hears of it first and expects that message.
 *
 * The octokit error carries the user's token in `request.headers.authorization`,
 * so it is never rethrown nor logged as is.
 */
export const enableAutoMergeAsUser = async (
  accessToken: string,
  pr: ReviewflowPr,
  { commitMessage, headSha, labelToAdd }: EnableAutoMergeAsUserOptions,
): Promise<void> => {
  const api = createApi(accessToken);
  try {
    const { data } = await api.pulls.get(prTarget(pr));
    const expectedHeadSha = headSha ?? data.head.sha;
    if (data.head.sha !== expectedHeadSha) throw createHeadMovedError();
    if (labelToAdd !== undefined) {
      const { pull_number: issueNumber, ...repo } = prTarget(pr);
      await api.issues.addLabels({
        ...repo,
        issue_number: issueNumber,
        labels: [labelToAdd],
      });
    }
    await api.graphql(enableAutoMergeMutation, {
      id: data.node_id,
      commitHeadline: commitMessage.title,
      commitBody: commitMessage.body,
      expectedHeadOid: expectedHeadSha,
    });
  } catch (error) {
    if (isGraphqlRefusal(error)) {
      logger.error("Github refused to enable the auto-merge", {
        messages: error.errors.map(({ message }) => message),
        prId: pr._id,
      });
      throw toGraphqlResourcesServerError(error);
    }
    if (!isGithubError(error)) throw error;

    logger.error("Could not enable the auto-merge on github", {
      status: error.status,
      message: error.response?.data?.message,
      prId: pr._id,
    });

    throw toResourcesServerError(error, autoMergeRefusalMessages);
  }
};
