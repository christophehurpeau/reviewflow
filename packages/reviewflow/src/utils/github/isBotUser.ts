import type { AccountOptions } from "@reviewflow/modules";
import type { RepoContext } from "../../context/repoContext";
import type { RestEndpointMethodTypes } from "../../octokit.ts";

interface PossibleBotUser {
  /** octokit types it `number | bigint` */
  id: number | bigint;
  login: string;
  type?: string | null;
}

/** what a `RepoContext` says of the accounts treated as bots */
export interface BotUsersContext {
  options: Pick<AccountOptions, "botUsers">;
}

/** by id: a renamed login can be registered by another account */
const isBotUserOption = (
  repoContext: BotUsersContext,
  user: Pick<PossibleBotUser, "id">,
): boolean =>
  repoContext.options.botUsers.some(({ id }) => id === Number(user.id));

export const checkIfUserIsBot = (
  repoContext: BotUsersContext,
  user: PossibleBotUser,
): boolean => {
  if (user.type === "Bot") return true;
  if (user.login.endsWith("-bot")) return true;
  return isBotUserOption(repoContext, user);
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
 * `autoApproveLabel` option: a GitHub App, a type GitHub sets itself, or an
 * account listed in `botUsers`. A login ending in `-bot` is not one: any
 * account can take it.
 */
export const checkIfUserIsTrustedBot = (
  repoContext: RepoContext,
  user: PossibleBotUser,
): boolean => {
  if (user.type === "Bot") return user.login !== GITHUB_ACTIONS_LOGIN;
  return isBotUserOption(repoContext, user);
};

export const areCommitsAllMadeByTrustedBots = (
  repoContext: RepoContext,
  commits: RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"],
): boolean =>
  commits.every(
    (c) =>
      c.author &&
      checkIfUserIsTrustedBot(repoContext, c.author as PossibleBotUser),
  );
