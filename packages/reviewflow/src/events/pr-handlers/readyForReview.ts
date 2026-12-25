import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext";
import * as slackUtils from "../../slack/utils.ts";
import { checkIfUserIsBot } from "../../utils/github/isBotUser.ts";
import { autoAddReviewers } from "./actions/autoAddReviewers.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { mergeOrEnableGithubAutoMerge } from "./actions/enableGithubAutoMerge.ts";
import { checkIsAutoApproveLabelPullRequest } from "./actions/syncAutoApprovalReviewRequests.ts";
import { updateReviewStatus } from "./actions/updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import hasLabelInPR from "./actions/utils/labels/hasLabelInPR.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";
import type { PullRequestFromRestEndpoint } from "./utils/fetchPr.ts";

export default function readyForReview(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.ready_for_review",
    (payload, context, repoContext) => {
      return payload.pull_request;
    },
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      const sender = context.payload.sender;
      const isFromBot = checkIfUserIsBot(repoContext, pullRequest.user!);
      const autoApproveLabel = repoContext.labels["review/auto-approve"];

      const membersForTeams = await Promise.all(
        pullRequest.requested_teams!.map(async (requestedTeam) => ({
          requestedTeam,
          members: await repoContext.getMembersForTeams([requestedTeam.id]),
        })),
      );

      let updatedPullRequest: PullRequestFromRestEndpoint | undefined;

      /* if repo is not ignored */
      if (reviewflowPrContext) {
        const autoMergeLabel = repoContext.labels["merge/automerge"];
        const stepsState = calcStepsState({
          repoContext,
          pullRequest,
          reviewflowPrContext,
        });

        const [updatedPr] = await Promise.all([
          fetchPr(context, pullRequest.number),
          (!isFromBot || !hasLabelInPR(pullRequest.labels, autoApproveLabel)) &&
            !checkIsAutoApproveLabelPullRequest(repoContext, pullRequest) &&
            autoAddReviewers(pullRequest, context, repoContext),

          updateReviewStatus(
            pullRequest,
            context,
            repoContext,
            stepsState,
            reviewflowPrContext,
          ),
          editOpenedPR({
            stepsState,
            pullRequest,
            context,
            appContext,
            repoContext,
            reviewflowPrContext,
            shouldUpdateCommentBodyInfos: true,
            shouldUpdateCommentBodyProgress: true,
          }),
          updateStatusCheckFromStepsState(
            stepsState,
            pullRequest,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
          ).then(async (statusCheckResult) => {
            if (
              repoContext.settings.allowAutoMerge &&
              hasLabelInPR(pullRequest.labels, autoMergeLabel)
            ) {
              await mergeOrEnableGithubAutoMerge(
                pullRequest,
                context,
                repoContext,
                reviewflowPrContext,
                undefined,
                statusCheckResult === "failure",
              );
            }
          }),
        ]);
        updatedPullRequest = updatedPr;
      }

      /* update slack home */
      updateSlackHomeForPr(repoContext, pullRequest, {
        owners: true,
        requestedReviewers: true,
        requestedTeams: true,
        teamMembers: membersForTeams.flatMap(({ members }) => members),
      });

      /* send slack notification */
      if (repoContext.slack) {
        const prChangesInformation =
          updatedPullRequest &&
          slackUtils.createPrChangesInformationFromPullRequestRest(
            updatedPullRequest,
          );
        const startReviewLink =
          reviewflowPrContext &&
          slackUtils.createStartReviewLink(
            reviewflowPrContext.reviewflowPr._id,
          );
        const createText = ({
          requestedTeam,
        }: {
          requestedTeam?: NonNullable<
            typeof pullRequest.requested_teams
          >[number];
        }): string =>
          `:eyes: ${repoContext.slack.mention(
            sender.login,
          )} marked as ready to review and requests ${
            !requestedTeam ? "your" : `your team _${requestedTeam.name}_`
          } review on ${slackUtils.createPrLink(pullRequest, repoContext)}${
            prChangesInformation ? ` · ${prChangesInformation}` : ""
          }${
            startReviewLink ? ` · ${startReviewLink}` : ""
          }\n> ${slackUtils.escapeText(pullRequest.title)}`;

        const messageRequestedReviewers = {
          text: createText({}),
        };

        await Promise.all([
          ...pullRequest.requested_reviewers!.map(async (potentialReviewer) => {
            if (sender.id === potentialReviewer!.id) return;

            const result = await repoContext.slack.postMessage(
              "pr-review",
              potentialReviewer as any,
              messageRequestedReviewers,
              // requestedTeam ? requestedTeam.id : undefined,
              undefined,
            );
            if (result) {
              await appContext.mongoStores.slackSentMessages.insertOne({
                type: "review-requested",
                typeId: `${pullRequest.id}_${potentialReviewer!.id}`,
                message: messageRequestedReviewers,
                account: repoContext.accountEmbed,
                sentTo: [result],
              });
            }
          }),
          ...membersForTeams.map(({ requestedTeam, members }) => {
            const message = { text: createText({ requestedTeam }) };

            return Promise.all(
              members.map(async (potentialReviewer) => {
                if (sender.login === potentialReviewer.login) return;

                const result = await repoContext.slack.postMessage(
                  "pr-review",
                  potentialReviewer,
                  message,
                  requestedTeam.id,
                );
                if (result) {
                  await appContext.mongoStores.slackSentMessages.insertOne({
                    type: "review-requested",
                    typeId: `${pullRequest.id}_${requestedTeam.id}_${potentialReviewer.id}`,
                    message,
                    account: repoContext.accountEmbed,
                    sentTo: [result],
                  });
                }
              }),
            );
          }),
        ]);
      }
    },
  );
}
