import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext";
import { checkIfUserIsBot } from "../../utils/github/isBotUser.ts";
import { autoAddReviewers } from "./actions/autoAddReviewers.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { mergeOrEnableGithubAutoMerge } from "./actions/enableGithubAutoMerge.ts";
import { checkIsAutoApproveLabelPullRequest } from "./actions/syncAutoApprovalReviewRequests.ts";
import { updateReviewStatus } from "./actions/updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import hasLabelInPR from "./actions/utils/labels/hasLabelInPR.ts";
import {
  calcStepsState,
  isAllStepsExceptMergePassed,
} from "./actions/utils/steps/calcStepsState.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";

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
      const isFromBot = checkIfUserIsBot(repoContext, pullRequest.user!);
      const autoApproveLabel = repoContext.labels["review/auto-approve"];

      const membersForTeams = await Promise.all(
        pullRequest.requested_teams!.map(async (requestedTeam) => ({
          requestedTeam,
          members: await repoContext.getMembersForTeams([requestedTeam.id]),
        })),
      );

      /* if repo is not ignored */
      if (reviewflowPrContext) {
        const autoMergeLabel = repoContext.labels["merge/automerge"];
        const stepsState = calcStepsState({
          repoContext,
          pullRequest,
          reviewflowPrContext,
        });

        await Promise.all([
          (!isFromBot || !hasLabelInPR(pullRequest.labels, autoApproveLabel)) &&
            !checkIsAutoApproveLabelPullRequest(repoContext, pullRequest) &&
            autoAddReviewers({
              pullRequest,
              context,
              repoContext,
              reviewflowPr: reviewflowPrContext.reviewflowPr,
            }),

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
          ).then(async () => {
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
                !isAllStepsExceptMergePassed(stepsState),
              );
            }
          }),
        ]);
      }

      /* update slack home */
      updateSlackHomeForPr(repoContext, pullRequest, {
        owners: true,
        requestedReviewers: true,
        requestedTeams: true,
        teamMembers: membersForTeams.flatMap(({ members }) => members),
      });
    },
  );
}
