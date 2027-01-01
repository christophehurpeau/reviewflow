import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { checkIfUserIsBot } from "../../utils/github/isBotUser.ts";
import { getChecksAndStatusesForPullRequest } from "../../utils/github/pullRequest/checksAndStatuses.ts";
import { autoAddReviewers } from "./actions/autoAddReviewers.ts";
import { autoAssignPRToCreator } from "./actions/autoAssignPRToCreator.ts";
import { catchUpMissedChecks } from "./actions/catchUpMissedChecks.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { mergeOrEnableGithubAutoMerge } from "./actions/enableGithubAutoMerge.ts";
import { checkIsAutoApproveLabelPullRequest } from "./actions/syncAutoApprovalReviewRequests.ts";
import { updateReviewStatus } from "./actions/updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
// import { defaultCommentBody } from './actions/utils/body/updateBody';
import hasLabelInPR from "./actions/utils/labels/hasLabelInPR.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { syncLabels } from "./actions/utils/syncLabel.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import type { PullRequestLabels } from "./utils/PullRequestData.ts";
import { checkIfBotRequestsAutoMergeOnOpen } from "./utils/checkIfBotRequestsAutoMergeOnOpen.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
// import { createReviewflowComment } from './utils/reviewflowComment';

export default function opened(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.opened",
    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;
      return payload.pull_request;
    },
    async (pullRequest, context, repoContext, reviewflowPrContext) => {
      if (reviewflowPrContext === null) return;
      const isFromBot = checkIfUserIsBot(repoContext, pullRequest.user!);
      const requestsAutoMerge = await checkIfBotRequestsAutoMergeOnOpen(
        context,
        repoContext,
        pullRequest,
      );
      const autoMergeLabel = repoContext.labels["merge/automerge"];
      const autoApproveLabel = repoContext.labels["review/auto-approve"];
      let pullRequestLabels: PullRequestLabels = pullRequest.labels;

      if (requestsAutoMerge) {
        // sync labels before `editOpenedPR` to make sure comment has automerge selected
        pullRequestLabels = await syncLabels(
          pullRequest,
          context,
          [
            {
              shouldHaveLabel: true,
              label: autoMergeLabel,
            },
          ],
          { appContext, reviewflowPr: reviewflowPrContext.reviewflowPr },
        );
      }

      await Promise.all<unknown>([
        !isFromBot && autoAssignPRToCreator(pullRequest, context, repoContext),
        !pullRequest.draft &&
          (!isFromBot || !hasLabelInPR(pullRequestLabels, autoApproveLabel)) &&
          !checkIsAutoApproveLabelPullRequest(repoContext, pullRequest) &&
          autoAddReviewers({
            pullRequest,
            context,
            repoContext,
            reviewflowPr: reviewflowPrContext.reviewflowPr,
          }),

        getChecksAndStatusesForPullRequest(context, pullRequest, {
          appContext,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
        }) // get required (pending) statuses or checks
          .then(async (checksAndStatuses) => {
            reviewflowPrContext.reviewflowPr.checksConclusion =
              checksAndStatuses.checksConclusionRecord;
            reviewflowPrContext.reviewflowPr.statusesConclusion =
              checksAndStatuses.statusesConclusionRecord;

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
              requestsAutoMerge &&
                mergeOrEnableGithubAutoMerge(
                  pullRequest,
                  context,
                  repoContext,
                  reviewflowPrContext,
                  context.payload.sender,
                  true,
                ),
              updateStatusCheckFromStepsState(
                stepsState,
                pullRequest,
                context,
                repoContext,
                appContext,
                reviewflowPrContext,
                pullRequestLabels,
              ),
              editOpenedPR({
                fromOpenedEvent: true,
                isHeadProcessed: true,
                pullRequest,
                pullRequestLabels,
                context,
                appContext,
                repoContext,
                reviewflowPrContext,
                stepsState,
                shouldUpdateCommentBodyInfos: true,
                shouldUpdateCommentBodyProgress: true,
                checksAndStatuses,
                pushedAt: new Date(),
              }),
            ]);
          }),
      ]);

      await catchUpMissedChecks({
        pullRequest,
        context,
        appContext,
        repoContext,
        reviewflowPrContext,
      });

      updateSlackHomeForPr(repoContext, pullRequest, {
        owners: true,
      });
    },
    // https://sentry.io/organizations/chrp/issues/3888881569/?project=1243466&query=is%3Aunresolved&referrer=issue-stream
    // https://github.com/christophehurpeau/reviewflow/pull/617
    // (pullRequest, context) => ({
    //   reviewflowCommentPromise: createReviewflowComment(
    //     pullRequest.number,
    //     context,
    //     defaultCommentBody,
    //   ),
    // }),
  );
}
