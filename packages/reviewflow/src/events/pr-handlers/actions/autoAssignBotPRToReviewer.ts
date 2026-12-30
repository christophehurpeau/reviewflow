import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { ExcludesFalsy } from "../../../utils/Excludes.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData.ts";
import { toBasicUser } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";

interface AutoAssignBotPRToReviewerOptions {
  pullRequest: PullRequestFromRestEndpoint;
  context: ProbotEvent<"pull_request_review.submitted">;
  appContext: AppContext;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
}

/**
 * Nobody owns the pull request of a bot: once reviewed, it leaves the review
 * requests and would be in no one's list. A review that only comments decides
 * nothing, and would keep the pull request from the one who approves it later.
 *
 * Done on the review only, never caught up by a later event: it would assign
 * again someone who was unassigned by hand.
 */
export const autoAssignBotPRToReviewer = async ({
  pullRequest,
  context,
  appContext,
  repoContext,
  reviewflowPrContext,
}: AutoAssignBotPRToReviewerOptions): Promise<void> => {
  const { user: reviewer, state } = context.payload.review;

  if (!repoContext.options.autoAssignToCreator) return;
  if (state !== "approved" && state !== "changes_requested") return;
  if (pullRequest.state !== "open") return;
  if (!pullRequest.assignees || pullRequest.assignees.length > 0) return;
  if (!pullRequest.user || !checkIfUserIsBot(repoContext, pullRequest.user)) {
    return;
  }
  if (!reviewer || checkIfUserIsBot(repoContext, reviewer)) return;

  try {
    // GitHub ignores an account that cannot be assigned: its answer is stored
    const { data: issue } = await context.octokit.rest.issues.addAssignees({
      ...context.repo(),
      issue_number: pullRequest.number,
      assignees: [reviewer.login],
    });
    const assignees = (issue.assignees ?? [])
      .filter(ExcludesFalsy)
      .map(toBasicUser);

    // the `assigned` webhook of this bot's own assignments is ignored
    await appContext.mongoStores.prs.partialUpdateOne(
      reviewflowPrContext.reviewflowPr,
      { $set: { assignees } },
    );
    reviewflowPrContext.reviewflowPr.assignees = assignees;
  } catch (error) {
    context.log.error(
      { ...context.pullRequest(), err: error },
      "reviewSubmitted: could not assign the reviewer",
    );
  }
};
