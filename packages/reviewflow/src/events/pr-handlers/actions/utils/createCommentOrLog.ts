import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { ProbotEvent } from "../../../probot-types";

interface CreateCommentOrLogOptions {
  pullRequestNumber: number;
  body: string;
}

/** GitHub can refuse a comment (archived or deleted repository, too many comments): what it reports is done anyway */
export const createCommentOrLog = async <Name extends EmitterWebhookEventName>(
  context: ProbotEvent<Name>,
  { pullRequestNumber, body }: CreateCommentOrLogOptions,
): Promise<void> => {
  try {
    await context.octokit.rest.issues.createComment(
      context.repo({ issue_number: pullRequestNumber, body }),
    );
  } catch (error) {
    context.log.error(
      { err: error, prNumber: pullRequestNumber },
      "Could not comment",
    );
  }
};
