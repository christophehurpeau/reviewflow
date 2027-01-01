import type { ReviewflowPr } from "@reviewflow/core";
import type { UserRef } from "@reviewflow/modules";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { ExcludesFalsy } from "../../../utils/Excludes.ts";
import { isThisBotLogin } from "../../../utils/github/isBotUser.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { getFailedOrWaitingChecksAndStatuses } from "../utils/getFailedOrWaitingChecksAndStatuses.ts";
import { createEmptyReviews } from "../utils/groupReviewsWithState.ts";
import {
  checkIsAutoApproveLabelAuthor,
  decideAutoApprovalReviewRequests,
} from "./utils/autoApprovalReviewRequests.ts";
import { isTargetingDefaultBranch } from "./utils/autoApproveLabelChanges.ts";
import { excludeDeclinedReviewers } from "./utils/excludeDeclinedReviewers.ts";
import hasLabelInPR from "./utils/labels/hasLabelInPR.ts";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  getRestrictedReviewersToRequest,
  readAutoApprovedHeadSha,
  toApprovals,
} from "./utils/restrictedApprobation.ts";

const getAuthorId = (
  pullRequest: PullRequestWithDecentData,
): number | undefined =>
  pullRequest.user ? Number(pullRequest.user.id) : undefined;

/**
 * Its auto-approve label may approve it: reviewflow then makes the review
 * requests of `syncAutoApprovalReviewRequests` only, not those made on opening
 * or before a merge.
 */
export const checkIsAutoApproveLabelPullRequest = (
  repoContext: RepoContext,
  pullRequest: PullRequestWithDecentData,
): boolean =>
  checkIsAutoApproveLabelAuthor(
    repoContext.options.autoApproveLabel,
    getAuthorId(pullRequest),
  );

const getRequestedReviewerIds = (
  pullRequest: PullRequestWithDecentData,
): number[] =>
  (pullRequest.requested_reviewers ?? [])
    .filter(ExcludesFalsy)
    .map((reviewer) => ("id" in reviewer ? Number(reviewer.id) : undefined))
    .filter(ExcludesFalsy);

interface GetAwaitedReviewersParams {
  repoContext: RepoContext;
  pullRequest: PullRequestWithDecentData;
  requestedReviewerIds: number[];
  reviewflowPr: ReviewflowPr;
}

const getAwaitedReviewers = ({
  repoContext,
  pullRequest,
  requestedReviewerIds,
  reviewflowPr,
}: GetAwaitedReviewersParams): UserRef[] => {
  const { restrictAutoMergeTo, autoReviewers } = repoContext.options;
  const authorId = getAuthorId(pullRequest);

  const restrictedReviewers = checkIsMissingRestrictedApprobation({
    restrictAutoMergeTo,
    authorId,
    approvals: toApprovals(reviewflowPr.reviews),
    lastPushes: reviewflowPr.lastPushes,
    isAutoApprovedForHead: false,
  })
    ? getRestrictedReviewersToRequest({
        restrictAutoMergeTo,
        authorId,
        requestedReviewerIds,
      })
    : [];

  const hasRequestedReviews =
    requestedReviewerIds.length > 0 ||
    (pullRequest.requested_teams ?? []).length > 0;
  const missingAutoReviewers = hasRequestedReviews
    ? []
    : autoReviewers.filter(
        ({ id }) =>
          id !== authorId &&
          !restrictedReviewers.some((reviewer) => reviewer.id === id),
      );

  return [...restrictedReviewers, ...missingAutoReviewers];
};

interface SyncAutoApprovalReviewRequestsParams<
  Name extends EventsWithRepository,
> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<Name>;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
}

/**
 * Brings the review requests of a pull request its auto-approve label may
 * approve in line with that approval, see `decideAutoApprovalReviewRequests`.
 * `pullRequest` must be fresh: its requested reviewers decide who is asked.
 */
export const syncAutoApprovalReviewRequests = async <
  Name extends EventsWithRepository,
>({
  pullRequest,
  context,
  repoContext,
  reviewflowPrContext,
}: SyncAutoApprovalReviewRequestsParams<Name>): Promise<void> => {
  if (
    pullRequest.state !== "open" ||
    pullRequest.draft ||
    !checkIsAutoApproveLabelPullRequest(repoContext, pullRequest)
  ) {
    return;
  }

  const { reviewflowPr } = reviewflowPrContext;
  const reviews = reviewflowPr.reviews ?? createEmptyReviews();
  const approved = reviews.approved;
  const approverIds = approved.map(({ id }) => id);
  const requestedReviewerIds = getRequestedReviewerIds(pullRequest);

  const hasAutoApproveLabel = hasLabelInPR(
    pullRequest.labels,
    repoContext.labels["review/auto-approve"],
  );
  const hasBotReviewed = [
    ...reviews.approved,
    ...reviews.changesRequested,
    ...reviews.dismissed,
  ].some(({ login }) => isThisBotLogin(login));

  const { toRequest: awaited, toWithdraw } = decideAutoApprovalReviewRequests({
    isAutoApprovalPending:
      hasAutoApproveLabel &&
      !hasBotReviewed &&
      reviewflowPr.autoApproveLabelCheckedHeadSha === undefined,
    isAutoApprovedForHead: checkIsAutoApprovedForHead({
      hasAutoApproveLabelConfig: true,
      hasAutoApproveLabel,
      isTargetingDefaultBranch: isTargetingDefaultBranch(pullRequest.base),
      autoApprovedHeadSha: readAutoApprovedHeadSha(
        reviewflowPr,
        repoContext.options.autoApproveLabel,
      ),
      headSha: pullRequest.head.sha,
      approvedLogins: approved.map(({ login }) => login),
    }),
    checksState:
      reviewflowPr.checksConclusion && reviewflowPr.statusesConclusion
        ? getFailedOrWaitingChecksAndStatuses(
            {
              checksConclusionRecord: reviewflowPr.checksConclusion,
              statusesConclusionRecord: reviewflowPr.statusesConclusion,
            },
            repoContext,
          ).state
        : undefined,
    reviewRequested: reviews.reviewRequested,
    requestedReviewerIds,
    awaitedReviewers: getAwaitedReviewers({
      repoContext,
      pullRequest,
      requestedReviewerIds,
      reviewflowPr,
    }),
    approverIds,
  });

  const toRequest = await excludeDeclinedReviewers(
    repoContext,
    reviewflowPr,
    awaited,
  );

  const logins = (reviewers: UserRef[]): string[] =>
    reviewers.map(({ login }) => login);

  try {
    if (toWithdraw.length > 0) {
      await context.octokit.rest.pulls.removeRequestedReviewers(
        context.repo({
          pull_number: pullRequest.number,
          reviewers: logins(toWithdraw),
        }),
      );
    }
    if (toRequest.length > 0) {
      await context.octokit.rest.pulls.requestReviewers(
        context.repo({
          pull_number: pullRequest.number,
          reviewers: logins(toRequest),
        }),
      );
    }
  } catch (error) {
    // a login can be a bot or not have access to the repository
    context.log.error(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        err: error,
        toRequest: logins(toRequest),
        toWithdraw: logins(toWithdraw),
      },
      "syncAutoApprovalReviewRequests: could not update the review requests",
    );
  }
};
