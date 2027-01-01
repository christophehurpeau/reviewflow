import type { AppContext } from "../../../context/AppContext";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { getChecksAndStatusesForPullRequest } from "../../../utils/github/pullRequest/checksAndStatuses.ts";
import { readCountedReviewerIds } from "../../../utils/github/pullRequest/countedApprovals.ts";
import { getReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext";
import { getFailedOrWaitingChecksAndStatuses } from "../utils/getFailedOrWaitingChecksAndStatuses.ts";
import { editOpenedPR } from "./editOpenedPR.ts";
import { disableGithubAutoMerge } from "./enableGithubAutoMerge.ts";
import { storeReviewFacts } from "./storeReviewFacts.ts";
import { tryToAutomerge } from "./tryToAutomerge.ts";
import { updateBranch } from "./updateBranch.ts";
import { syncAutoMergeCommitMessage } from "./updatePr.ts";
import { updatePrCommentBodyIfNeeded } from "./updatePrCommentBody.ts";
import { updateReviewStatus } from "./updateReviewStatus.ts";
import { updateReviews } from "./updateReviews.ts";
import { updateStatusCheckFromStepsState } from "./updateStatusCheckFromStepsState.ts";
import type { ActionKeys } from "./utils/body/prActions.ts";
import { calcDefaultOptions } from "./utils/body/prOptions.ts";
import { readCommentOptionsContext } from "./utils/body/readCommentOptionsContext.ts";
import { updateCommentOptions } from "./utils/body/updateBody.ts";
import { getSquashCoAuthors } from "./utils/commitCoAuthors.ts";
import { getStateChecksLabelsToSync } from "./utils/labels/getStateChecksLabelsToSync.ts";
import {
  recordAutoMergeRequest,
  setAutoMergeRequestedBy,
} from "./utils/mergeBy.ts";
import { calcStepsState } from "./utils/steps/calcStepsState.ts";
import type { LabelToSync } from "./utils/syncLabel.ts";
import { removeLabel, syncLabels } from "./utils/syncLabel.ts";

export const commentBodyEdited = async <Name extends EventsWithRepository>(
  pullRequest: PullRequestFromRestEndpoint,
  context: ProbotEvent<Name>,
  appContext: AppContext,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  /**
   * Another event may have rewritten the comment before this one is handled,
   * which unticks the actions: the current body no longer has them.
   */
  tickedActions: ActionKeys[],
): Promise<void> => {
  const automergeLabel = repoContext.labels["merge/automerge"];
  const skipCiLabel = repoContext.labels["merge/skip-ci"];
  const updateBranchLabel = repoContext.labels["merge/update-branch"];

  const {
    commentBody,
    options,
    actions: currentActions,
  } = updateCommentOptions(
    repoContext.settings,
    context.payload.repository.html_url,
    await readCommentOptionsContext(repoContext, pullRequest),
    reviewflowPrContext.commentBody,
    calcDefaultOptions(repoContext, pullRequest.labels),
  );
  const actions = new Set([...currentActions, ...tickedActions]);

  await updatePrCommentBodyIfNeeded({
    appContext,
    context,
    reviewflowPrContext,
    newBody: commentBody,
  });
  await syncAutoMergeCommitMessage({
    appContext,
    pullRequest,
    reviewflowPr: reviewflowPrContext.reviewflowPr,
    commentBody,
    defaultOptions: repoContext.options.prDefaultOptions,
    coAuthors: getSquashCoAuthors({
      repoContext,
      pullRequestAuthor: pullRequest.user,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
    }),
  });

  if (options) {
    const shouldUpdateChecks = actions.has("updateChecks");

    const [checksAndStatuses, reviewsState] = await Promise.all([
      shouldUpdateChecks &&
        getChecksAndStatusesForPullRequest(context, pullRequest, {
          appContext,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
        }),
      shouldUpdateChecks && getReviewsState(context, pullRequest),
    ]);

    const calcStateLabels = (): LabelToSync[] => {
      if (!checksAndStatuses) return [];
      const { state } = getFailedOrWaitingChecksAndStatuses(
        checksAndStatuses,
        repoContext,
      );
      return getStateChecksLabelsToSync(repoContext, state);
    };

    const persistLabels = {
      appContext,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
    };

    const updatedLabels = await syncLabels(
      pullRequest,
      context,
      [
        {
          shouldHaveLabel: options.autoMergeWithSkipCi,
          label: skipCiLabel,
        },
        {
          shouldHaveLabel: actions.has("updateBranch") ? true : null,
          label: updateBranchLabel,
          onAdd: async () => {
            await updateBranch({
              pullRequest,
              context,
              ...persistLabels,
              requester: context.payload.sender!,
            });
            if (updateBranchLabel) {
              await removeLabel(
                context,
                pullRequest,
                updateBranchLabel,
                persistLabels,
              );
            }
          },
        },
        {
          shouldHaveLabel: options.autoMerge,
          label: automergeLabel,
          onAdd: async (prLabels) => {
            const stepsState = calcStepsState({
              repoContext,
              pullRequest,
              reviewflowPrContext,
            });
            await updateStatusCheckFromStepsState(
              stepsState,
              pullRequest,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
              prLabels,
            );
            await recordAutoMergeRequest({
              repoContext,
              reviewflowPr: reviewflowPrContext.reviewflowPr,
              sender: context.payload.sender!,
              baseRef: pullRequest.base.ref,
            });
            await tryToAutomerge({
              pullRequest,
              pullRequestLabels: prLabels,
              context,
              repoContext,
              reviewflowPrContext,
              stepsState,
            });
          },
          onRemove: async (prLabels) => {
            const stepsState = calcStepsState({
              repoContext,
              pullRequest,
              reviewflowPrContext,
            });
            await updateStatusCheckFromStepsState(
              stepsState,
              pullRequest,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
              prLabels,
            );
            const isDisabled =
              !repoContext.settings.allowAutoMerge ||
              (await disableGithubAutoMerge(
                pullRequest,
                context,
                repoContext,
                reviewflowPrContext,
              ));
            if (isDisabled) {
              await setAutoMergeRequestedBy({
                ...persistLabels,
                requestedBy: null,
              });
            }
            return isDisabled;
          },
        },

        ...(shouldUpdateChecks ? calcStateLabels() : []),
      ],
      persistLabels,
    );

    // update checks and reviews after labels update.
    if (shouldUpdateChecks && checksAndStatuses && reviewsState) {
      const countedReviewerIds = await readCountedReviewerIds({
        context,
        repoContext,
        reviewsState,
      });
      await updateReviews({
        appContext,
        pullRequest,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
        reviewsState,
        countedReviewerIds,
      });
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
        storeReviewFacts({
          appContext,
          repoContext,
          pullRequest,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
          reviewsState,
          countedReviewerIds,
        }),
        updateReviewStatus(
          pullRequest,
          context,
          repoContext,
          stepsState,
          reviewflowPrContext,
        ),
        editOpenedPR({
          pullRequest,
          pullRequestLabels: updatedLabels,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          stepsState,
          shouldUpdateCommentBodyProgress: true,
          shouldUpdateCommentBodyInfos: true,
          checksAndStatuses,
          reviews: reviewflowPrContext.reviewflowPr.reviews,
        }),
        updateStatusCheckFromStepsState(
          stepsState,
          pullRequest,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
          updatedLabels,
        ),
      ]);
    }
  }
};
