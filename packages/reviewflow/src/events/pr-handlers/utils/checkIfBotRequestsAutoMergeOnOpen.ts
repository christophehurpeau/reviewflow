import type { RepoContext } from "../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import { readHasWriteAccess } from "../../../utils/github/pullRequest/countedApprovals.ts";
import type { ProbotEvent } from "../../probot-types.ts";

interface PullRequestOpenedByPossibleBot {
  user: { id: number | bigint; login: string; type?: string } | null;
  head: { repo: { id: number } | null };
  base: { repo: { id: number } };
}

/**
 * A login ending in `-bot` is open to any account, which can open a pull
 * request from a branch of the repository someone else pushed: only one with
 * write access makes its pull request ask for automerge.
 */
export const checkIfBotRequestsAutoMergeOnOpen = async (
  context: ProbotEvent<"pull_request.opened">,
  repoContext: RepoContext,
  { user, head, base }: PullRequestOpenedByPossibleBot,
): Promise<boolean> => {
  if (!user || !checkIfUserIsBot(repoContext, user)) return false;
  if (head.repo?.id !== base.repo.id) return false;
  return user.type === "Bot" || readHasWriteAccess(context, user.login);
};
