import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { checkIfIsThisBot } from "../../../utils/github/isBotUser.ts";
import { getChecksAndStatusesForPullRequest } from "../../../utils/github/pullRequest/checksAndStatuses.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { fetchPr } from "../utils/fetchPr.ts";
import { scheduleMergeableRefresh } from "../utils/refreshMergeable.ts";
import { calcAndUpdateChecksAndStatuses } from "./calcAndUpdateChecksAndStatuses.ts";
import { catchUpMissedChecks } from "./catchUpMissedChecks.ts";
import { editOpenedPR } from "./editOpenedPR.ts";
import type { ChangeOfReviewedCode } from "./endAutoMergeRequestOnChangeWithoutWriteAccess.ts";
import { endAutoMergeRequestOnChangeWithoutWriteAccess } from "./endAutoMergeRequestOnChangeWithoutWriteAccess.ts";
import { syncAutoApproval } from "./syncAutoApproval.ts";
import { syncAutoApprovalReviewRequests } from "./syncAutoApprovalReviewRequests.ts";
import { tryToAutomerge } from "./tryToAutomerge.ts";
import { updateStatusCheckFromStepsState } from "./updateStatusCheckFromStepsState.ts";
import { recordPush } from "./utils/pushes.ts";
import { calcStepsState } from "./utils/steps/calcStepsState.ts";

interface ProcessHeadChangeOptions<EventName extends EventsWithRepository> {
  context: ProbotEvent<EventName>;
  appContext: AppContext;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  /** carries the head to process */
  pullRequest: PullRequestWithDecentData;
  push: Extract<ChangeOfReviewedCode, { type: "push" | "unhandled-push" }>;
  previousSha: string | undefined;
  pushedAt?: Date;
}

/** a status is on a commit: closing it would pass the other pull requests on it */
const checkIsHeadOfAnotherPullRequest = async (
  appContext: AppContext,
  { _id, repo }: ReviewflowPr,
  headSha: string,
): Promise<boolean> =>
  (await appContext.mongoStores.prs.findOne({
    "repo.id": repo.id,
    headSha,
    isClosed: false,
    _id: { $ne: _id },
  })) !== undefined;

/**
 * Everything a new head changes, from the `synchronize` event of its push or,
 * when that event was lost or is still to come, from another event finding the
 * head reviewflow did not process (`reviewflowPr.headSha` stays the last head
 * processed here).
 *
 * A head that already moved again is left to the processing of the newer one,
 * which reads up-to-date data.
 */
export const processHeadChange = async <
  EventName extends EventsWithRepository,
>({
  context,
  appContext,
  repoContext,
  reviewflowPrContext,
  pullRequest,
  push,
  previousSha,
  pushedAt,
}: ProcessHeadChangeOptions<EventName>): Promise<void> => {
  // before the pull request is fetched, so that it reads the labels left
  await endAutoMergeRequestOnChangeWithoutWriteAccess({
    pullRequest,
    context,
    repoContext,
    reviewflowPrContext,
    change: push,
  });

  const [updatedPr, checksAndStatuses] = await Promise.all([
    fetchPr(context, pullRequest.number),
    getChecksAndStatusesForPullRequest(context, pullRequest),
  ]);

  if (updatedPr.head.sha !== pullRequest.head.sha) {
    context.log.info(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        headSha: pullRequest.head.sha,
        newerHeadSha: updatedPr.head.sha,
      },
      "processHeadChange: the head moved again, leaving it to the newer one",
    );
    return;
  }

  if (push.type === "unhandled-push" || !checkIfIsThisBot(push.author)) {
    await recordPush({
      appContext,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
      push: {
        ...(push.type === "push"
          ? { userId: push.author.id, at: new Date(pullRequest.updated_at) }
          : { userId: null, at: new Date() }),
        ...(previousSha && { previousSha }),
      },
    });
  }

  if (updatedPr.mergeable === null) {
    scheduleMergeableRefresh(
      { context, appContext, repoContext },
      { prNumber: updatedPr.number },
    );
  }

  // stored once everything below is done, see `isHeadProcessed`
  reviewflowPrContext.reviewflowPr.headSha = updatedPr.head.sha;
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
  await syncAutoApprovalReviewRequests({
    pullRequest: updatedPr,
    context,
    repoContext,
    reviewflowPrContext,
  });
  // the reviews held here still count the approval just withdrawn: the
  // event of the bot's review updates the status
  const isAutoApprovalWithdrawn =
    botReview === "REQUEST_CHANGES" || botReview === "DISMISS";

  const stepsState = calcStepsState({
    repoContext,
    pullRequest: updatedPr,
    reviewflowPrContext,
  });

  const isPreviousShaShared =
    previousSha !== undefined &&
    (await checkIsHeadOfAnotherPullRequest(
      appContext,
      reviewflowPrContext.reviewflowPr,
      previousSha,
    ));
  const previousShaToClose = isPreviousShaShared ? undefined : previousSha;

  await Promise.all([
    editOpenedPR({
      pullRequest: updatedPr,
      context,
      appContext,
      repoContext,
      reviewflowPrContext,
      stepsState,
      shouldUpdateCommentBodyInfos: true,
      shouldUpdateCommentBodyProgress: true,
      previousSha: previousShaToClose,
      pushedAt,
      isHeadProcessed: true,
      checksAndStatuses,
    }),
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
        previousShaToClose,
      ),
  ]);

  await catchUpMissedChecks({
    pullRequest: updatedPr,
    context,
    appContext,
    repoContext,
    reviewflowPrContext,
    shouldUpdateStatusCheckAndBodyProgress: !isAutoApprovalWithdrawn,
  });

  if (isAutoApprovalWithdrawn) return;

  await tryToAutomerge({
    pullRequest: updatedPr,
    context,
    repoContext,
    reviewflowPrContext,
  });
};
