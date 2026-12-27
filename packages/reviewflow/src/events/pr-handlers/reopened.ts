import { closedAtUnset, toFlowDatesSet } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import type { RepoContext } from "../../context/repoContext.ts";
import * as slackUtils from "../../slack/utils.ts";
import type { CreateOwnerPartOptions } from "../../slack/utils.ts";
import type { ProbotEvent } from "../probot-types.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { processHeadChange } from "./actions/processHeadChange.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { updateReviewStatus } from "./actions/updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import type { PullRequestWithDecentData } from "./utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "./utils/createPullRequestContext.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { getReviewersAndReviewStates } from "./utils/getReviewersAndReviewStates.ts";
import { getRolesFromPullRequestAndReviewers } from "./utils/getRolesFromPullRequestAndReviewers.ts";

/** a draft is not ready yet: it will be when it leaves draft */
const toReopenedReadyAtSet = (
  isDraft: boolean,
): { "flowDates.readyAt"?: Date } =>
  isDraft ? {} : { "flowDates.readyAt": new Date() };

interface ProcessReopenedHeadOptions {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<"pull_request.reopened">;
  appContext: AppContext;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
}

/** github sends no event for the commits pushed while it was closed */
const processReopenedHead = async ({
  pullRequest,
  context,
  appContext,
  repoContext,
  reviewflowPrContext,
}: ProcessReopenedHeadOptions): Promise<void> => {
  const processedHeadSha = reviewflowPrContext.reviewflowPr.headSha;
  const isHeadUnprocessed =
    processedHeadSha !== undefined && processedHeadSha !== pullRequest.head.sha;

  if (isHeadUnprocessed) {
    await processHeadChange({
      context,
      appContext,
      repoContext,
      reviewflowPrContext,
      pullRequest,
      push: { type: "unhandled-push" },
      previousSha: processedHeadSha,
    });
  } else {
    await syncAutoApproval({
      pullRequest,
      context,
      repoContext,
      appContext,
      reviewflowPrContext,
    });
  }

  const stepsState = calcStepsState({
    repoContext,
    pullRequest,
    reviewflowPrContext,
  });

  await Promise.all([
    updateReviewStatus(
      pullRequest,
      context,
      repoContext,
      stepsState,
      reviewflowPrContext,
    ),
    ...(isHeadUnprocessed
      ? []
      : [
          updateStatusCheckFromStepsState(
            stepsState,
            pullRequest,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
          ),
          editOpenedPR({
            pullRequest,
            context,
            appContext,
            repoContext,
            reviewflowPrContext,
            stepsState,
            shouldUpdateCommentBodyProgress: true,
            shouldUpdateCommentBodyInfos: true,
          }),
        ]),
  ]);
};

export default function reopened(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.reopened",
    (payload, context, repoContext) => {
      return payload.pull_request;
    },
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      /* if repo is not ignored */
      if (reviewflowPrContext) {
        const { reviewflowPr } = reviewflowPrContext;
        await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
          $set: {
            isDraft: pullRequest.draft === true,
            isMerged: false,
            ...(reviewflowPr.flowDates
              ? toReopenedReadyAtSet(pullRequest.draft === true)
              : toFlowDatesSet({
                  createdAt: new Date(pullRequest.created_at),
                  openedAt: new Date(),
                  readyAt: pullRequest.draft ? undefined : new Date(),
                })),
          },
          $unset: reviewflowPr.flowDates?.closedAt ? closedAtUnset : {},
        });

        await processReopenedHead({
          pullRequest,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
        });
      }

      /* update slack home */
      const teamMembers = await repoContext.getMembersForTeams(
        pullRequest.requested_teams
          ? pullRequest.requested_teams.map((team) => team.id)
          : [],
      );
      updateSlackHomeForPr(repoContext, pullRequest, {
        owners: true,
        requestedReviewers: true,
        requestedTeams: true,
        teamMembers,
      });

      /* send notifications to assignees and followers */
      const { reviewers } = await getReviewersAndReviewStates(context);
      const { owner, assigneesNotOwner, followers } =
        getRolesFromPullRequestAndReviewers(pullRequest, reviewers);

      const senderMention = repoContext.slack.mention(
        context.payload.sender.login,
      );
      const prLink = slackUtils.createPrLink(pullRequest, repoContext);

      const createMessage = (
        createOwnerPartOptions: CreateOwnerPartOptions,
      ): string => {
        const ownerPart = slackUtils.createOwnerPart(repoContext, pullRequest, {
          ...createOwnerPartOptions,
          isSender: context.payload.sender.id === owner!.id,
        });

        return `:recycle: ${senderMention} reopened ${ownerPart} ${prLink}\n> ${slackUtils.escapeText(pullRequest.title)}`;
      };

      await Promise.all([
        context.payload.sender.id === owner!.id
          ? undefined
          : repoContext.slack.postMessage("pr-lifecycle", owner!, {
              text: createMessage({ isOwner: true }),
            }),
        ...assigneesNotOwner!.map((assignee) => {
          if (context.payload.sender.id === assignee!.id) return undefined;
          return repoContext.slack.postMessage("pr-lifecycle", assignee!, {
            text: createMessage({ isAssigned: true }),
          });
        }),
        ...followers.map((follower) => {
          if (context.payload.sender.id === follower.id) return undefined;
          return repoContext.slack.postMessage(
            "pr-lifecycle-follow",
            follower,
            { text: createMessage({}) },
          );
        }),
      ]);
    },
  );
}
