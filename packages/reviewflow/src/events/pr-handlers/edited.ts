import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { getChecksAndStatusesForPullRequest } from "../../utils/github/pullRequest/checksAndStatuses.ts";
import { editOpenedPR } from "./actions/editOpenedPR.ts";
import { endAutoMergeRequestOnChangeWithoutWriteAccess } from "./actions/endAutoMergeRequestOnChangeWithoutWriteAccess.ts";
import { processHeadChange } from "./actions/processHeadChange.ts";
import { tryToAutomerge } from "./actions/tryToAutomerge.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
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

      if (context.payload.changes.base) {
        await endAutoMergeRequestOnChangeWithoutWriteAccess({
          pullRequest,
          context,
          repoContext,
          reviewflowPrContext,
          change: { type: "base", author: sender },
        });
      }

      const processedHeadSha = reviewflowPrContext.reviewflowPr.headSha;
      // a pull request reviewflow meets here for the first time (imported with
      // its repository, or opened before the installation): no push of it is
      // known, its head is read in full below and becomes the processed one,
      // so that the checks of that head are no longer ignored
      const isHeadUnrecorded = !processedHeadSha;

      const [updatedPullRequest, checksAndStatuses] = await Promise.all([
        fetchPr(context, context.payload.pull_request.number),
        context.payload.changes.base ||
        isHeadUnrecorded ||
        !reviewflowPrContext.reviewflowPr.checksConclusion
          ? getChecksAndStatusesForPullRequest(context, pullRequest)
          : undefined,
      ]);

      if (
        processedHeadSha &&
        processedHeadSha !== updatedPullRequest.head.sha
      ) {
        await processHeadChange({
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          pullRequest: updatedPullRequest,
          push: { type: "unhandled-push" },
          previousSha: processedHeadSha,
        });
        return;
      }

      if (checksAndStatuses) {
        reviewflowPrContext.reviewflowPr.checksConclusion =
          checksAndStatuses.checksConclusionRecord;
        reviewflowPrContext.reviewflowPr.statusesConclusion =
          checksAndStatuses.statusesConclusionRecord;
      }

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
        updateStatusCheckFromStepsState(
          stepsState,
          updatedPullRequest,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
        ),
      ]);

      await tryToAutomerge({
        pullRequest: updatedPullRequest,
        context,
        repoContext,
        reviewflowPrContext,
      });
    },
  );
}
