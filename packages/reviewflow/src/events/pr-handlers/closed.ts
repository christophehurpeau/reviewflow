import { toClosedAtSet, toFlowDatesSet } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import * as slackUtils from "../../slack/utils.ts";
import type { CreateOwnerPartOptions } from "../../slack/utils.ts";
import { markMergeConflictAsDone } from "./actions/mergeConflictSlackMessage.ts";
import { updateCommentBodyOnClose } from "./actions/updateCommentBodyOnClose.ts";
import { updateReviewStatus } from "./actions/updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { getSlackChannelsOnMerge } from "./actions/utils/autoApproveLabel.ts";
import { parseOptions } from "./actions/utils/body/parseBody.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { toReviewState } from "./actions/utils/steps/reviewState.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { getReviewersAndReviewStates } from "./utils/getReviewersAndReviewStates.ts";
import { getRolesFromPullRequestAndReviewers } from "./utils/getRolesFromPullRequestAndReviewers.ts";

export default function closed(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.closed",
    (payload) => payload.pull_request,
    async (pullRequest, context, repoContext, reviewflowPrContext) => {
      /* if repo is not ignored */
      if (reviewflowPrContext) {
        /* update status, update automerge queue, delete branch */
        const repo = context.payload.repository;

        const stepsState = calcStepsState({
          repoContext,
          pullRequest,
          reviewflowPrContext,
        });

        const isMerged = (pullRequest as any).merged === true;
        const closedAt = new Date(pullRequest.closed_at!);

        const updateClosedPromise = appContext.mongoStores.prs.partialUpdateOne(
          reviewflowPrContext.reviewflowPr,
          {
            $set: {
              isClosed: true,
              isMerged,
              reviewState: toReviewState(stepsState.codeReview),
              ...(reviewflowPrContext.reviewflowPr.flowDates
                ? toClosedAtSet(closedAt)
                : toFlowDatesSet({
                    createdAt: new Date(pullRequest.created_at),
                    openedAt: new Date(pullRequest.created_at),
                    closedAt,
                  })),
            },
          },
        );

        if (isMerged) {
          const isNotFork = pullRequest.head.repo?.id === repo.id;
          const options = parseOptions(
            reviewflowPrContext.commentBody,
            repoContext.options.prDefaultOptions,
          );

          await Promise.all([
            updateClosedPromise,
            isNotFork && options.deleteAfterMerge
              ? context.octokit.rest.git
                  .deleteRef(
                    context.repo({ ref: `heads/${pullRequest.head.ref}` }),
                  )
                  .catch(() => {})
              : undefined,
            updateCommentBodyOnClose({
              appContext,
              repoContext,
              pullRequest,
              stepsState,
              context,
              reviewflowPrContext,
            }),
            ...getSlackChannelsOnMerge(
              repoContext.options.approveOnLabel,
              repo.id,
              pullRequest.labels.map(({ name }) => name),
            ).map(({ channel, labelNames }) =>
              repoContext.slack.postChannelMessage(channel, {
                text: `${repoContext.slack.mention(
                  context.payload.sender.login,
                )} merged ${slackUtils.createOwnerPart(repoContext, pullRequest, { isSender: context.payload.sender.id === pullRequest.user?.id })} ${slackUtils.createPrLink(pullRequest, repoContext)} with the label ${labelNames.join(", ")}\n> ${slackUtils.escapeText(pullRequest.title)}`,
              }),
            ),
          ]);
        } else {
          await Promise.all([
            updateClosedPromise,
            updateReviewStatus(
              pullRequest,
              context,
              repoContext,
              stepsState,
              reviewflowPrContext,
            ),
            updateStatusCheckFromStepsState(
              stepsState,
              pullRequest,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
            ),
            updateCommentBodyOnClose({
              appContext,
              repoContext,
              pullRequest,
              stepsState,
              context,
              reviewflowPrContext,
            }),
          ]);
        }
      }

      await markMergeConflictAsDone(appContext, repoContext, pullRequest.id);

      /* update slack home */
      const teamMembers = await repoContext.getMembersForTeams(
        pullRequest.requested_teams!.map((team) => team.id),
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

        return `${
          (pullRequest as any).merged
            ? `:rocket: ${senderMention} merged`
            : `:wastebasket: ${senderMention} closed`
        } ${ownerPart} ${prLink}\n> ${slackUtils.escapeText(pullRequest.title)}`;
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
