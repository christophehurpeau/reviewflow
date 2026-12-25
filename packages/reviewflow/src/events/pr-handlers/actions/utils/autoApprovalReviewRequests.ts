import type { ChecksAndStatusesState, ReviewerRequest } from "@reviewflow/core";
import type { AutoApproveLabel, UserRef } from "@reviewflow/modules";

export const checkIsAutoApproveLabelAuthor = (
  autoApproveLabel: AutoApproveLabel | undefined,
  authorId: number | undefined,
): boolean =>
  autoApproveLabel?.authors.some(({ id }) => id === authorId) ?? false;

interface DecideAutoApprovalReviewRequestsParams {
  isAutoApprovedForHead: boolean;
  /** the pull request carries the auto-approve label the bot did not check yet */
  isAutoApprovalPending: boolean;
  /** `undefined` while the checks of the head were not read yet */
  checksState: ChecksAndStatusesState | undefined;
  /** the pending requests, as stored: only they tell who made them */
  reviewRequested: ReviewerRequest[];
  /** every reviewer requested on github, by a person or a bot */
  requestedReviewerIds: number[];
  /** the reviewers the pull request waits for while it is not auto-approved */
  awaitedReviewers: UserRef[];
  approverIds: number[];
}

export interface AutoApprovalReviewRequests {
  toRequest: UserRef[];
  toWithdraw: UserRef[];
}

const noReviewRequests: AutoApprovalReviewRequests = {
  toRequest: [],
  toWithdraw: [],
};

/**
 * The review requests reviewflow makes or withdraws on a pull request its
 * auto-approve label may approve. While the approval holds for the head,
 * nobody is asked, and the requests reviewflow made are withdrawn: those a
 * person made stay. Otherwise reviewflow asks once the bot decided on the
 * label and the checks of the head are no longer pending, so that the
 * approval of a pull request labeled just after it was opened, or whose head a
 * workflow is about to change, is not preceded by a request nobody needs.
 */
export const decideAutoApprovalReviewRequests = ({
  isAutoApprovedForHead,
  isAutoApprovalPending,
  checksState,
  reviewRequested,
  requestedReviewerIds,
  awaitedReviewers,
  approverIds,
}: DecideAutoApprovalReviewRequestsParams): AutoApprovalReviewRequests => {
  if (isAutoApprovedForHead) {
    return {
      toRequest: [],
      toWithdraw: reviewRequested
        .filter(
          ({ id, isRequestedByThisBot }) =>
            isRequestedByThisBot && requestedReviewerIds.includes(id),
        )
        .map(({ id, login }) => ({ id, login })),
    };
  }

  if (
    isAutoApprovalPending ||
    checksState === undefined ||
    checksState === "pending"
  ) {
    return noReviewRequests;
  }

  return {
    toRequest: awaitedReviewers.filter(
      ({ id }) =>
        !requestedReviewerIds.includes(id) && !approverIds.includes(id),
    ),
    toWithdraw: [],
  };
};
