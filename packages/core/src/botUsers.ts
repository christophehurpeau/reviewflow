import type { AccountOptions } from "@reviewflow/modules";

type BotUsers = AccountOptions["botUsers"];

export interface PossibleBotUser {
  /** octokit types it `number | bigint` */
  id: number | bigint;
  login: string;
  type?: string | null;
}

/** by id: a renamed login can be registered by another account */
export const isListedBotUser = (
  botUsers: BotUsers,
  user: Pick<PossibleBotUser, "id">,
): boolean => botUsers.some(({ id }) => id === Number(user.id));

export const isBotUser = (botUsers: BotUsers, user: PossibleBotUser): boolean =>
  user.type === "Bot" ||
  user.login.endsWith("-bot") ||
  isListedBotUser(botUsers, user);
