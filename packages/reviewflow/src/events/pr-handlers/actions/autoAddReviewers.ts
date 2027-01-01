import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { ReviewflowPr } from "@reviewflow/core";
import type { RepoContext } from "../../../context/repoContext";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import { excludeDeclinedReviewers } from "./utils/excludeDeclinedReviewers.ts";

interface AutoAddReviewersOptions<Name extends EmitterWebhookEventName> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<Name>;
  repoContext: RepoContext;
  reviewflowPr: ReviewflowPr;
}

export const autoAddReviewers = async <Name extends EmitterWebhookEventName>({
  pullRequest,
  context,
  repoContext,
  reviewflowPr,
}: AutoAddReviewersOptions<Name>): Promise<void> => {
  if (
    !pullRequest.requested_reviewers ||
    pullRequest.requested_reviewers.length > 0
  ) {
    return;
  }

  const autoReviewers = await excludeDeclinedReviewers(
    repoContext,
    reviewflowPr,
    repoContext.options.autoReviewers.filter(
      ({ id }) => Number(pullRequest.user?.id) !== id,
    ),
  );

  if (autoReviewers.length === 0) return;

  await context.octokit.rest.pulls.requestReviewers(
    context.pullRequest({
      pull_number: pullRequest.number,
      reviewers: autoReviewers.map(({ login }) => login),
    }),
  );
};
