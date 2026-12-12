import type { BasicUser } from "@reviewflow/core";
import type { RepoContext } from "../../context/repoContext";
import type { RestEndpointMethodTypes } from "../../octokit.ts";

export const checkIfUserIsBot = (
  repoContext: RepoContext,
  user: Pick<BasicUser, "login" | "type">,
): boolean => {
  if (user.type === "Bot") return true;
  if (user.login.endsWith("-bot")) return true;
  if (repoContext.config.botUsers) {
    return repoContext.config.botUsers.includes(user.login);
  }
  return false;
};

/** only for a login GitHub resolved itself: a `[bot]` suffix cannot be taken by a user account */
export const isThisBotLogin = (login: string): boolean =>
  login === `${process.env.REVIEWFLOW_NAME}[bot]`;

export const checkIfIsThisBot = (user: {
  login: string;
  type?: string;
}): boolean => {
  return user.type === "Bot" && isThisBotLogin(user.login);
};

/** writers drive it from a workflow of their own branch */
const GITHUB_ACTIONS_LOGIN = "github-actions[bot]";

/**
 * A bot whose pull requests the auto-approve label approves without the
 * `autoApproveLabel` config: a GitHub App, a type GitHub sets itself, or an
 * account listed in `botUsers`. A login ending in `-bot` is not one: any
 * account can take it.
 */
export const checkIfUserIsTrustedBot = (
  repoContext: RepoContext,
  user: Pick<BasicUser, "login" | "type">,
): boolean => {
  if (user.type === "Bot") return user.login !== GITHUB_ACTIONS_LOGIN;
  return repoContext.config.botUsers?.includes(user.login) === true;
};

export const areCommitsAllMadeByTrustedBots = (
  repoContext: RepoContext,
  commits: RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"],
): boolean =>
  commits.every(
    (c) =>
      c.author && checkIfUserIsTrustedBot(repoContext, c.author as BasicUser),
  );
