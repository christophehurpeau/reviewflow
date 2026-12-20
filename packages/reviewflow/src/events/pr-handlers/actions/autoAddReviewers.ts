import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { RepoContext } from "../../../context/repoContext";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";

export const autoAddReviewers = async <Name extends EmitterWebhookEventName>(
  pullRequest: PullRequestWithDecentData,
  context: ProbotEvent<Name>,
  repoContext: RepoContext,
): Promise<void> => {
  if (
    !pullRequest.requested_reviewers ||
    pullRequest.requested_reviewers.length > 0
  ) {
    return;
  }

  const autoReviewers = repoContext.options.autoReviewers
    .filter(({ id }) => Number(pullRequest.user?.id) !== id)
    .map(({ login }) => login);

  if (autoReviewers.length === 0) return;

  await context.octokit.rest.pulls.requestReviewers(
    context.pullRequest({
      pull_number: pullRequest.number,
      reviewers: autoReviewers,
    }),
  );
};
