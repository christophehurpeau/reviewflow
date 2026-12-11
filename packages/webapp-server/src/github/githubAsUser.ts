import { Octokit } from "@octokit/rest";
import type { ReviewflowPr } from "@reviewflow/core";
import { ResourcesServerError } from "liwi-resources-server";

export const createApi = (accessToken: string): Octokit =>
  new Octokit({ auth: accessToken });

export const prTarget = (pr: ReviewflowPr) => ({
  owner: pr.account.login,
  repo: pr.repo.name,
  pull_number: pr.pr.number,
});

export interface GithubErrorShape {
  status: number;
  response?: { data?: { message?: string } };
}

export const isGithubError = (error: unknown): error is GithubErrorShape =>
  typeof error === "object" &&
  error !== null &&
  typeof (error as { status?: unknown }).status === "number";

export interface GithubRefusalMessages {
  /** a 403 without github's own message */
  refused: string;
  /** a 422 without github's own message */
  notAccepted: string;
  /** any other status */
  failed: string;
}

/**
 * Github's own message is the only place the real reason lives for 403 and 422 —
 * saml enforcement, a secondary rate limit, reviewing your own pull request —
 * so it is forwarded rather than replaced.
 */
export const toResourcesServerError = (
  { status, response }: GithubErrorShape,
  messages: GithubRefusalMessages,
): ResourcesServerError => {
  const githubMessage = response?.data?.message;

  switch (status) {
    case 401:
      return new ResourcesServerError(
        "UNAUTHENTICATED",
        "Your github authorization expired, sign in again",
      );
    case 403:
      return new ResourcesServerError(
        "FORBIDDEN",
        githubMessage || messages.refused,
      );
    case 404:
      return new ResourcesServerError(
        "NOT_FOUND",
        "This pull request is not visible with your github account",
      );
    case 422:
      return new ResourcesServerError(
        "BAD_REQUEST",
        githubMessage || messages.notAccepted,
      );
    default:
      return new ResourcesServerError("UNEXPECTED_ERROR", messages.failed);
  }
};
