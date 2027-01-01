import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { getChecksAndStatusesForPullRequest } from "../../utils/github/pullRequest/checksAndStatuses.ts";
import {
  calcAndUpdateChecksAndStatuses,
  getChecksAndStatusesState,
} from "./actions/calcAndUpdateChecksAndStatuses.ts";
import { catchUpMissedChecks } from "./actions/catchUpMissedChecks.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { endAutoMergeRequestOnChangeWithoutWriteAccess } from "./actions/endAutoMergeRequestOnChangeWithoutWriteAccess.ts";
import { forgetReplacedCheckRuns } from "./actions/forgetReplacedCheckRuns.ts";
import { processHeadChange } from "./actions/processHeadChange.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { tryToAutomerge } from "./actions/tryToAutomerge.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { setAutoMergeRequestedBy } from "./actions/utils/mergeBy.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";

export default function edited(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.edited",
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
      if (reviewflowPrContext == null) return;

      const sender = context.payload.sender;
      if (checkIfIsThisBot(sender)) {
        return;
      }

      const isBaseChanged = context.payload.changes.base !== undefined;
      if (isBaseChanged) {
        await endAutoMergeRequestOnChangeWithoutWriteAccess({
          pullRequest,
          context,
          repoContext,
          reviewflowPrContext,
          change: { type: "base", author: sender },
        });
        const requestedBy =
          reviewflowPrContext.reviewflowPr.autoMergeRequestedBy;
        if (requestedBy) {
          await setAutoMergeRequestedBy({
            appContext,
            reviewflowPr: reviewflowPrContext.reviewflowPr,
            requestedBy: { ...requestedBy, baseRef: pullRequest.base.ref },
          });
        }
      }

      const processedHeadSha = reviewflowPrContext.reviewflowPr.headSha;
      // a pull request reviewflow meets here for the first time (imported with
      // its repository, or opened before the installation): no push of it is
      // known, its head is read in full below and becomes the processed one,
      // so that the checks of that head are no longer ignored
      const isHeadUnrecorded = !processedHeadSha;

      const updatedPullRequest = await fetchPr(
        context,
        context.payload.pull_request.number,
      );

      const knownHeadSha = processedHeadSha ?? pullRequest.head.sha;
      if (knownHeadSha !== updatedPullRequest.head.sha) {
        await processHeadChange({
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          pullRequest: updatedPullRequest,
          push: { type: "unhandled-push" },
          previousSha: knownHeadSha,
        });
        return;
      }

      const checksAndStatuses =
        isBaseChanged ||
        isHeadUnrecorded ||
        !reviewflowPrContext.reviewflowPr.checksConclusion
          ? await getChecksAndStatusesForPullRequest(
              context,
              updatedPullRequest,
              { appContext, reviewflowPr: reviewflowPrContext.reviewflowPr },
            )
          : undefined;
      const previousChecksState = getChecksAndStatusesState(
        reviewflowPrContext.reviewflowPr,
        repoContext,
      );

      if (checksAndStatuses) {
        reviewflowPrContext.reviewflowPr.checksConclusion =
          checksAndStatuses.checksConclusionRecord;
        reviewflowPrContext.reviewflowPr.statusesConclusion =
          checksAndStatuses.statusesConclusionRecord;
      } else if (
        await forgetReplacedCheckRuns({
          context,
          appContext,
          reviewflowPrContext,
          headSha: updatedPullRequest.head.sha,
        })
      ) {
        // the status and the comment are updated below
        await calcAndUpdateChecksAndStatuses(
          context,
          appContext,
          repoContext,
          updatedPullRequest,
          reviewflowPrContext,
          false,
        );
        if (
          getChecksAndStatusesState(
            reviewflowPrContext.reviewflowPr,
            repoContext,
          ) !== previousChecksState
        ) {
          updateSlackHomeForPr(repoContext, updatedPullRequest, {
            owners: true,
          });
        }
      }

      // the new base brings in commits its rules did not check
      const botReview = isBaseChanged
        ? await syncAutoApproval({
            pullRequest: updatedPullRequest,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
          })
        : null;
      const isAutoApprovalWithdrawn =
        botReview === "REQUEST_CHANGES" || botReview === "DISMISS";

      const stepsState = calcStepsState({
        repoContext,
        pullRequest: updatedPullRequest,
        reviewflowPrContext,
      });

      await Promise.all([
        editOpenedPR({
          pullRequest: updatedPullRequest,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          stepsState,
          shouldUpdateCommentBodyInfos: true,
          shouldUpdateCommentBodyProgress: true,
          isHeadProcessed: isHeadUnrecorded,
          checksAndStatuses,
        }),
        !isAutoApprovalWithdrawn &&
          updateStatusCheckFromStepsState(
            stepsState,
            updatedPullRequest,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
          ),
      ]);

      if (isHeadUnrecorded) {
        await catchUpMissedChecks({
          pullRequest: updatedPullRequest,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          shouldUpdateStatusCheckAndBodyProgress: !isAutoApprovalWithdrawn,
        });
      }

      if (isAutoApprovalWithdrawn) return;

      await tryToAutomerge({
        pullRequest: updatedPullRequest,
        context,
        repoContext,
        reviewflowPrContext,
      });
    },
  );
}
