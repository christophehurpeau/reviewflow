import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { CreateOwnerPartOptions } from "../../../slack/utils.ts";
import {
  createInlineCode,
  createOwnerPart,
  createPrLink,
} from "../../../slack/utils.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type {
  PullRequestFromRestEndpoint,
  PullRequestLabels,
} from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { FailedOrWaitingChecksAndStatuses } from "../utils/getFailedOrWaitingChecksAndStatuses.ts";
import { getFailedOrWaitingChecksAndStatuses } from "../utils/getFailedOrWaitingChecksAndStatuses.ts";
import { getOwnersFromPullRequest } from "../utils/getRolesFromPullRequestAndReviewers.ts";
import { syncAutoApprovalReviewRequests } from "./syncAutoApprovalReviewRequests.ts";
import { updateCommentBodyProgressFromStepsState } from "./updateCommentBodyProgressFromStepsState.ts";
import { updateStatusCheckFromStepsState } from "./updateStatusCheckFromStepsState.ts";
import { getStateChecksLabelsToSync } from "./utils/labels/getStateChecksLabelsToSync.ts";
import {
  markAsDoneSlackSentMessages,
  sendOrUpdateSlackMessage,
} from "./utils/slackUtils.ts";
import { calcStepsState } from "./utils/steps/calcStepsState.ts";
import { syncLabels } from "./utils/syncLabel.ts";

async function checksAndStatusesSlackMessageAddOrUpdate(
  appContext: AppContext,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  pullRequest: PullRequestFromRestEndpoint,
  failedOrWaitingChecksAndStatuses: FailedOrWaitingChecksAndStatuses,
  previousSha?: string,
): Promise<void> {
  if (!repoContext.slack) return;

  const type = "pr-checksAndStatuses";

  if (previousSha) {
    const previousShaTypeId = `${repoContext.repoEmbed.id}_${pullRequest.id}_${previousSha}`;
    await markAsDoneSlackSentMessages(appContext, repoContext, {
      type,
      typeId: previousShaTypeId,
    });
    return;
  }

  const { state } = failedOrWaitingChecksAndStatuses;
  const typeId = `${repoContext.repoEmbed.id}_${pullRequest.id}_${reviewflowPrContext.reviewflowPr.headSha}`;

  switch (state) {
    case "passed": {
      await markAsDoneSlackSentMessages(appContext, repoContext, {
        type,
        typeId,
      });

      break;
    }
    case "failed": {
      const createText = (
        createOwnerPartOptions: CreateOwnerPartOptions,
      ): string => {
        const prLink = createPrLink(pullRequest, repoContext);
        const prOwnership = createOwnerPart(
          repoContext,
          pullRequest,
          createOwnerPartOptions,
        );

        const failedChecksAndStatuses = [
          ...failedOrWaitingChecksAndStatuses.failedChecks,
          ...failedOrWaitingChecksAndStatuses.failedStatuses,
        ];
        const failedChecksAndStatusesString = failedChecksAndStatuses
          .map(createInlineCode)
          .join(", ");

        return `:red_circle: Check${
          failedChecksAndStatuses.length > 1 ? "s" : ""
        } ${failedChecksAndStatusesString} failed on ${prOwnership} ${prLink}`;
      };

      const isPrClosed = !!pullRequest.closed_at;

      const { owner, assigneesNotOwner } =
        getOwnersFromPullRequest(pullRequest);
      await Promise.all([
        owner &&
          sendOrUpdateSlackMessage(
            appContext,
            repoContext,
            {
              type,
              typeId,
              messageId: "owner",
              messageCategory: "pr-checksAndStatuses",
              message: {
                text: createText({ isOwner: true }),
              },
              sendTo: [owner],
            },
            !isPrClosed,
          ),
        assigneesNotOwner &&
          sendOrUpdateSlackMessage(
            appContext,
            repoContext,
            {
              type,
              typeId,
              messageId: "assignees",
              messageCategory: "pr-checksAndStatuses",
              message: {
                text: createText({ isAssigned: true }),
              },
              sendTo: assigneesNotOwner,
            },
            !isPrClosed,
          ),
      ]);
      break;
    }
    case "pending": {
      // if state is pending, we wait for resolution before creating/updating the message
      // Note that a pr can go back to pending when the ci triggers another job or a github app adds a pending status or check.
      // When a new commit is pushed, the sha changes.
      break;
    }

    // no default
  }
}

/**
 * The conclusion the slack home displays, so a handler can tell an actual
 * transition from one of the many check events that do not change it.
 */
export function getChecksAndStatusesState(
  reviewflowPr: ReviewflowPrContext["reviewflowPr"],
  repoContext: RepoContext,
): FailedOrWaitingChecksAndStatuses["state"] | undefined {
  if (!reviewflowPr.checksConclusion || !reviewflowPr.statusesConclusion) {
    return undefined;
  }

  return getFailedOrWaitingChecksAndStatuses(
    {
      checksConclusionRecord: reviewflowPr.checksConclusion,
      statusesConclusionRecord: reviewflowPr.statusesConclusion,
    },
    repoContext,
  ).state;
}

export async function calcAndUpdateChecksAndStatuses<
  EventName extends EventsWithRepository,
>(
  context: ProbotEvent<EventName>,
  appContext: AppContext,
  repoContext: RepoContext,
  pullRequest: PullRequestFromRestEndpoint,
  reviewflowPrContext: ReviewflowPrContext,
  updateStatusCheckAndBodyProgress = true,
  previousSha?: string,
): Promise<PullRequestLabels> {
  if (
    !reviewflowPrContext.reviewflowPr.checksConclusion ||
    !reviewflowPrContext.reviewflowPr.statusesConclusion
  ) {
    return pullRequest.labels;
  }

  const failedOrWaitingChecksAndStatuses = getFailedOrWaitingChecksAndStatuses(
    {
      checksConclusionRecord: reviewflowPrContext.reviewflowPr.checksConclusion,
      statusesConclusionRecord:
        reviewflowPrContext.reviewflowPr.statusesConclusion,
    },
    repoContext,
  );

  const slackMessageAddOrUpdatePromise =
    checksAndStatusesSlackMessageAddOrUpdate(
      appContext,
      repoContext,
      reviewflowPrContext,
      pullRequest,
      failedOrWaitingChecksAndStatuses,
      previousSha,
    );

  const { state } = failedOrWaitingChecksAndStatuses;

  const updatedLabels = await syncLabels(
    pullRequest,
    context,
    getStateChecksLabelsToSync(repoContext, state),
    { appContext, reviewflowPr: reviewflowPrContext.reviewflowPr },
  );

  if (updateStatusCheckAndBodyProgress) {
    const stepsState = calcStepsState({
      repoContext,
      pullRequest,
      reviewflowPrContext,
    });

    await Promise.all([
      updateStatusCheckFromStepsState(
        stepsState,
        pullRequest,
        context,
        repoContext,
        appContext,
        reviewflowPrContext,
        updatedLabels,
      ),
      updateCommentBodyProgressFromStepsState({
        appContext,
        stepsState,
        context,
        reviewflowPrContext,
      }),
      syncAutoApprovalReviewRequests({
        pullRequest,
        context,
        repoContext,
        reviewflowPrContext,
      }),
    ]);
  }

  await slackMessageAddOrUpdatePromise;

  return updatedLabels;
}
