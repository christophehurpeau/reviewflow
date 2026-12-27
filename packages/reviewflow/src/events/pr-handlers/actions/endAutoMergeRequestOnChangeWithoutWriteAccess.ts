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

interface ChangeAuthor {
  id: number;
  login: string;
  type?: string;
}

export type ChangeOfReviewedCode =
  | { type: "push"; author: ChangeAuthor }
  | { type: "base"; author: ChangeAuthor }
  /** a head found while its push event was lost or is still to come */
  | { type: "unhandled-push" };

const describeChange = (change: ChangeOfReviewedCode): string => {
  if (change.type === "unhandled-push") {
    return "the branch of this pull request changed without reviewflow knowing who pushed to it, and a fork can be pushed to without write access to this repository.";
  }
  const action =
    change.type === "push"
      ? "pushed to the branch of this pull request"
      : "changed the base branch of this pull request";
  return `@${change.author.login}, who has no write access to this repository, ${action}.`;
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
 * Only a fork can be pushed to without write access: same-repository branches
 * spare the permission request, and the bot accounts pushing to them. The
 * author of a pull request can switch its base without write access. On a fork, a push whose author is unknown is treated as one without write access.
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

  if (
    !checkIsFromFork(pullRequest) &&
    (change.type !== "base" || change.author.type === "Bot")
  ) {
    return false;
  }
  if (
    change.type !== "unhandled-push" &&
    (checkIfIsThisBot(change.author) ||
      (await readHasWriteAccess(context, change.author.login)))
  ) {
    return false;
  }

  context.log.info(
    {
      ...context.repo({ issue_number: pullRequest.number }),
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

  await updatePrCommentBodyOptions(
    pullRequest,
    context,
    repoContext,
    reviewflowPrContext,
    {
      autoMerge: false,
    },
  );
  await setAutoMergeRequestedBy({
    appContext,
    reviewflowPr,
    requestedBy: null,
  });

  await context.octokit.rest.issues.createComment(
    context.repo({
      issue_number: pullRequest.number,
      body: `${requester ? `@${requester.login} ` : ""}Automerge was disabled: ${describeChange(change)} Request it again once the changes are reviewed.`,
    }),
  );

  return true;
};
