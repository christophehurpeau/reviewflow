import { isTargetingDefaultBranch } from "../autoApproveLabelChanges.ts";
import hasLabelInPR from "../labels/hasLabelInPR.ts";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  readAutoApprovedHeadSha,
  toApprovals,
} from "../restrictedApprobation.ts";
import type { BaseStepState, CalcStepOptions } from "./BaseStepState";

// TODO if was pr draft, requires a new review

export interface CodeReviewStepState extends BaseStepState {
  hasRequestedReviewers: boolean;
  hasRequestedTeams: boolean;
  hasChangesRequested: boolean;
  hasApprovals: boolean;
  isMissingReview: boolean;
  isMissingApprobation: boolean;
  isMissingRestrictedApprobation: boolean;
  isApproved: boolean;
  /** the logins of the last reviews requesting changes */
  changesRequestedByLogins: string[];
  /** the users and teams whose review is requested */
  requestedReviewerNames: string[];
  /** the accounts an approval must come from, see `restrictAutoMergeTo` */
  restrictedApproverNames: string[];
}

export function calcCodeReviewStep({
  repoContext,
  pullRequest,
  reviewflowPrContext,
}: CalcStepOptions): CodeReviewStepState {
  const hasRequestedReviewers = Boolean(
    pullRequest.requested_reviewers &&
    pullRequest.requested_reviewers.length > 0,
  );
  const hasRequestedTeams = Boolean(
    pullRequest.requested_teams && pullRequest.requested_teams.length > 0,
  );

  const hasChangesRequested =
    reviewflowPrContext.reviewflowPr.reviews?.changesRequested.length > 0;

  const approvals = reviewflowPrContext.reviewflowPr.reviews?.approved ?? [];
  const hasApprovals = approvals.length > 0;

  const approvedLogins = approvals.map((approval) => approval.login);
  const isMissingRestrictedApprobation = checkIsMissingRestrictedApprobation({
    restrictAutoMergeTo: repoContext.options.restrictAutoMergeTo,
    authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
    approvals: toApprovals(reviewflowPrContext.reviewflowPr.reviews),
    lastPushes: reviewflowPrContext.reviewflowPr.lastPushes,
    isAutoApprovedForHead: checkIsAutoApprovedForHead({
      hasAutoApproveLabelConfig:
        repoContext.options.autoApproveLabel !== undefined,
      hasAutoApproveLabel: hasLabelInPR(
        pullRequest.labels,
        repoContext.labels["review/auto-approve"],
      ),
      isTargetingDefaultBranch: isTargetingDefaultBranch(pullRequest.base),
      autoApprovedHeadSha: readAutoApprovedHeadSha(
        reviewflowPrContext.reviewflowPr,
        repoContext.options.autoApproveLabel,
      ),
      headSha: pullRequest.head.sha,
      approvedLogins,
    }),
  });

  const isMissingApprobation =
    isMissingRestrictedApprobation ||
    (repoContext.options.requiresReviewRequest ||
    pullRequest.user?.type === "Bot" ||
    pullRequest.user?.id !== repoContext.accountEmbed.id
      ? !hasApprovals
      : false);

  const isMissingReview =
    !pullRequest.draft &&
    !pullRequest.closed_at &&
    (hasRequestedReviewers ||
      hasRequestedTeams ||
      (isMissingApprobation && repoContext.options.requiresReviewRequest));

  const isApproved =
    hasApprovals &&
    !isMissingApprobation &&
    !hasRequestedReviewers &&
    !hasRequestedTeams;

  return {
    state: (() => {
      if (hasChangesRequested) return "failed";
      if (hasRequestedReviewers || hasRequestedTeams || hasChangesRequested) {
        return "in-progress";
      }
      if (!isMissingApprobation) {
        return "passed";
      }
      if (hasApprovals) return "in-progress";
      return "not-started";
    })(),
    isMissingReview,
    hasRequestedReviewers,
    hasRequestedTeams,
    hasChangesRequested,
    hasApprovals,
    isMissingApprobation,
    isMissingRestrictedApprobation,
    isApproved,
    changesRequestedByLogins: (
      reviewflowPrContext.reviewflowPr.reviews?.changesRequested ?? []
    ).map(({ login }) => login),
    requestedReviewerNames: [
      ...(pullRequest.requested_reviewers ?? []),
      ...(pullRequest.requested_teams ?? []),
    ].flatMap((reviewer) => {
      if (!reviewer) return [];
      return "login" in reviewer ? reviewer.login : reviewer.name;
    }),
    restrictedApproverNames:
      repoContext.options.restrictAutoMergeTo?.map(({ login }) => login) ?? [],
  };
}
