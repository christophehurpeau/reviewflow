import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { checkIfIsThisBot } from "../../../utils/github/isBotUser.ts";
import { disableGithubAutoMergeMutation } from "../../../utils/github/pullRequest/autoMerge.ts";
import { readHasWriteAccess } from "../../../utils/github/pullRequest/countedApprovals.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { updatePrCommentBodyOptions } from "./updatePrCommentBody.ts";
import hasLabelInPR from "./utils/labels/hasLabelInPR.ts";
import { setAutoMergeRequestedBy } from "./utils/mergeBy.ts";
import { removeLabel } from "./utils/syncLabel.ts";

export type ChangeOfReviewedCode = "base" | "push";

const changeDescriptions: Record<ChangeOfReviewedCode, string> = {
  push: "pushed to the branch of this pull request",
  base: "changed the base branch of this pull request",
};

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

const checkIsFromFork = (pullRequest: PullRequestWithDecentData): boolean =>
  pullRequest.head.repo?.full_name !== pullRequest.base.repo.full_name;

interface EndAutoMergeRequestOnChangeWithoutWriteAccessOptions<
  EventName extends EventsWithRepository,
> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  change: ChangeOfReviewedCode;
}

/**
 * GitHub disables its auto-merge when someone without write access pushes to
 * the head branch or switches the base: the request was made for code that
 * changed since, and the stored approvals are not tied to a head. The automerge
 * label, the option and the requester end the same way, so that no later event
 * merges or enables auto-merge again on the new code.
 *
 * Only a fork can be changed without write access: same-repository branches
 * spare the permission request, and the bot accounts pushing to them.
 *
 * Returns whether the request ended.
 */
export const endAutoMergeRequestOnChangeWithoutWriteAccess = async <
  EventName extends EventsWithRepository,
>({
  pullRequest,
  context,
  repoContext,
  reviewflowPrContext,
  change,
}: EndAutoMergeRequestOnChangeWithoutWriteAccessOptions<EventName>): Promise<boolean> => {
  const { reviewflowPr } = reviewflowPrContext;
  const autoMergeLabel = repoContext.labels["merge/automerge"];
  const hasAutoMergeLabel = hasLabelInPR(pullRequest.labels, autoMergeLabel);
  const requester = reviewflowPr.autoMergeRequestedBy;

  if (!hasAutoMergeLabel && !requester && !pullRequest.auto_merge) {
    return false;
  }

  const sender = context.payload.sender;
  if (
    !sender ||
    checkIfIsThisBot(sender) ||
    !checkIsFromFork(pullRequest) ||
    (await readHasWriteAccess(context, sender.login))
  ) {
    return false;
  }

  context.log.info(
    {
      ...context.repo({ issue_number: pullRequest.number }),
      sender: sender.login,
      change,
    },
    "change without write access: ending the automerge request",
  );

  const { appContext } = repoContext;

  if (pullRequest.auto_merge) {
    try {
      await disableGithubAutoMergeMutation(context, {
        pullRequestId: pullRequest.node_id,
      });
    } catch (error) {
      context.log.info(
        { ...context.repo({ issue_number: pullRequest.number }), error },
        "auto-merge already disabled by github",
      );
    }
  }

  if (hasAutoMergeLabel && autoMergeLabel) {
    try {
      await removeLabel(context, pullRequest, autoMergeLabel, {
        appContext,
        reviewflowPr,
      });
    } catch (error) {
      // removed meanwhile by the auto_merge_disabled event of the same change
      if (!isNotFound(error)) throw error;
    }
  }

  await updatePrCommentBodyOptions(context, repoContext, reviewflowPrContext, {
    autoMerge: false,
  });
  await setAutoMergeRequestedBy({
    appContext,
    reviewflowPr,
    requestedBy: null,
  });

  await context.octokit.rest.issues.createComment(
    context.repo({
      issue_number: pullRequest.number,
      body: `${requester ? `@${requester.login} ` : ""}Automerge was disabled: @${sender.login}, who has no write access to this repository, ${changeDescriptions[change]}. Request it again once the changes are reviewed.`,
    }),
  );

  return true;
};
