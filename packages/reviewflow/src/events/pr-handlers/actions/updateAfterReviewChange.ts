import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { readCountedReviewerIds } from "../../../utils/github/pullRequest/countedApprovals.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { EventsWithPullRequest } from "../utils/createPullRequestHandler.ts";
import { fetchPr } from "../utils/fetchPr.ts";
import type { ReceivedReviewRequest } from "../utils/groupReviewsWithState.ts";
import { groupReviewsState } from "../utils/groupReviewsWithState.ts";
import { readMissingChecks } from "./readMissingChecks.ts";
import { storeReviewFacts } from "./storeReviewFacts.ts";
import { syncAutoApprovalReviewRequests } from "./syncAutoApprovalReviewRequests.ts";
import { tryToAutomerge } from "./tryToAutomerge.ts";
import { updateCommentBodyProgressFromStepsState } from "./updateCommentBodyProgressFromStepsState.ts";
import { syncAutoMergeCommitMessage } from "./updatePr.ts";
import { updateReviewStatus } from "./updateReviewStatus.ts";
import { updateStatusCheckFromStepsState } from "./updateStatusCheckFromStepsState.ts";
import { getSquashCoAuthors } from "./utils/commitCoAuthors.ts";
import { calcStepsState } from "./utils/steps/calcStepsState.ts";
import { toReviewState } from "./utils/steps/reviewState.ts";

export interface UpdateAfterReviewChangeResult {
  wasMerged: boolean;
}

export async function updateAfterReviewChange<
  EventName extends EventsWithPullRequest,
>(
  pullRequest: PullRequestFromRestEndpoint,
  context: ProbotEvent<EventName>,
  appContext: AppContext,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  reviewsState: ReviewsState,
  requestedNow?: ReceivedReviewRequest,
): Promise<UpdateAfterReviewChangeResult> {
  const countedReviewerIds = await readCountedReviewerIds({
    context,
    repoContext,
    reviewsState,
  });
  // calcStepsState reads the reviews from the context
  reviewflowPrContext.reviewflowPr.reviews = groupReviewsState(
    reviewsState,
    reviewflowPrContext.reviewflowPr.reviews,
    countedReviewerIds,
    requestedNow,
  );

  await readMissingChecks({
    pullRequest,
    context,
    appContext,
    reviewflowPrContext,
  });

  const stepsState = calcStepsState({
    pullRequest,
    repoContext,
    reviewflowPrContext,
  });

  const updateReviewflowPrPromise = appContext.mongoStores.prs.partialUpdateOne(
    reviewflowPrContext.reviewflowPr,
    {
      $set: {
        reviews: reviewflowPrContext.reviewflowPr.reviews,
        reviewState: toReviewState(stepsState.codeReview),
      },
    },
  );

  await Promise.all([
    updateReviewflowPrPromise,
    storeReviewFacts({
      appContext,
      repoContext,
      pullRequest,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
      reviewsState,
      countedReviewerIds,
    }),
    // on a bot pull request, the approvers are credited in the commit
    syncAutoMergeCommitMessage({
      appContext,
      pullRequest,
      reviewflowPr: reviewflowPrContext.reviewflowPr,
      commentBody: reviewflowPrContext.commentBody,
      defaultOptions: repoContext.options.prDefaultOptions,
      coAuthors: getSquashCoAuthors({
        repoContext,
        pullRequestAuthor: pullRequest.user,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
      }),
    }),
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
    updateCommentBodyProgressFromStepsState({
      appContext,
      stepsState,
      context,
      reviewflowPrContext,
    }),
  ]);

  await syncAutoApprovalReviewRequests({
    pullRequest,
    context,
    repoContext,
    reviewflowPrContext,
  });

  const { wasMerged } = await tryToAutomerge({
    pullRequest: await fetchPr(context, pullRequest.number),
    context,
    repoContext,
    reviewflowPrContext,
    stepsState,
  });
  return {
    wasMerged,
  };
}
