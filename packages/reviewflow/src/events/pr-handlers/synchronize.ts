import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { getChecksAndStatusesForPullRequest } from "../../utils/github/pullRequest/checksAndStatuses.ts";
import { calcAndUpdateChecksAndStatuses } from "./actions/calcAndUpdateChecksAndStatuses.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { endAutoMergeRequestOnChangeWithoutWriteAccess } from "./actions/endAutoMergeRequestOnChangeWithoutWriteAccess.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { tryToAutomerge } from "./actions/tryToAutomerge.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";
import { scheduleMergeableRefresh } from "./utils/refreshMergeable.ts";

export default function synchronize(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.synchronize",

    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;
      return payload.pull_request;
    },
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      if (!reviewflowPrContext) return;

      // before the pull request is fetched, so that it reads the labels left
      await endAutoMergeRequestOnChangeWithoutWriteAccess({
        pullRequest,
        context,
        repoContext,
        reviewflowPrContext,
        change: "push",
      });

      const [updatedPr, checksAndStatuses] = await Promise.all([
        fetchPr(context, pullRequest.number),
        // on new sync, fetch checks as they changed since last commit / changed for new base head
        getChecksAndStatusesForPullRequest(context, pullRequest),
      ]);
      // old and new sha
      // const { before, after } = context.payload;
      const previousSha = (context.payload as any).before as string;

      if (updatedPr.mergeable === null) {
        scheduleMergeableRefresh(
          { context, appContext, repoContext },
          { prNumber: updatedPr.number },
        );
      }

      // update reviewflowPrContext for calcAndUpdateChecksAndStatuses
      reviewflowPrContext.reviewflowPr.checksConclusion =
        checksAndStatuses.checksConclusionRecord;
      reviewflowPrContext.reviewflowPr.statusesConclusion =
        checksAndStatuses.statusesConclusionRecord;

      const updatedLabels = await calcAndUpdateChecksAndStatuses(
        context,
        appContext,
        repoContext,
        updatedPr,
        reviewflowPrContext,
        false,
        previousSha,
      );

      // before the status of the new head: it must not count an approval
      // given to the previous one
      const botReview = await syncAutoApproval({
        pullRequest: updatedPr,
        context,
        repoContext,
        appContext,
        reviewflowPrContext,
      });
      // the reviews held here still count the approval just withdrawn: the
      // event of the bot's review updates the status
      const isAutoApprovalWithdrawn = botReview === "REQUEST_CHANGES";

      const stepsState = calcStepsState({
        repoContext,
        pullRequest: updatedPr,
        reviewflowPrContext,
      });

      // headSha is updated there too
      await Promise.all([
        editOpenedPR({
          pullRequest: updatedPr,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          stepsState,
          shouldUpdateCommentBodyInfos: true,
          shouldUpdateCommentBodyProgress: true, // CI
          previousSha,
          pushedAt: new Date(),
          checksAndStatuses,
        }),
        // update status check if new commit is pushed
        previousSha &&
          !isAutoApprovalWithdrawn &&
          updateStatusCheckFromStepsState(
            stepsState,
            pullRequest,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
            updatedLabels,
            previousSha,
          ),
      ]);

      if (isAutoApprovalWithdrawn) return;

      await tryToAutomerge({
        pullRequest: updatedPr,
        context,
        repoContext,
        reviewflowPrContext,
      });
    },
  );
}
