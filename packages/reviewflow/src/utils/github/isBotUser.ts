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

export const areCommitsAllMadeByBots = (
  repoContext: RepoContext,
  commits: RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"],
): boolean =>
  commits.every(
    (c) => c.author && checkIfUserIsBot(repoContext, c.author as BasicUser),
  );
