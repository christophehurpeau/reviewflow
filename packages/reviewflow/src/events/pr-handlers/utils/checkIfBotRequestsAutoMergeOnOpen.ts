import type { RepoContext } from "../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";

interface PullRequestOpenedByPossibleBot {
  user: { id: number | bigint; login: string; type?: string } | null;
  head: { repo: { id: number } | null };
  base: { repo: { id: number } };
}

/**
 * A login ending in `-bot` is open to any account, so only a branch of the
 * repository itself, which takes write access to push, makes a bot's pull
 * request ask for automerge.
 */
export const checkIfBotRequestsAutoMergeOnOpen = (
  repoContext: RepoContext,
  pullRequest: PullRequestOpenedByPossibleBot,
): boolean =>
  pullRequest.user !== null &&
  checkIfUserIsBot(repoContext, pullRequest.user) &&
  pullRequest.head.repo?.id === pullRequest.base.repo.id;
