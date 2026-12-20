import type { ApproveOnLabel } from "@reviewflow/modules";
import { getLabeledApproveOnLabelRules } from "./autoApproveLabel.ts";
import { formatNames } from "./autoApproveLabelChanges.ts";

/**
 * Starts the body of the review requesting changes once an automatic approval
 * no longer holds. It tells that review apart from the approvals, which have no
 * body, once github reports both as dismissed.
 */
export const AWAITING_HUMAN_REVIEW = "Waiting for another human review";

export const isAwaitingHumanReviewBody = (
  body: string | null | undefined,
): boolean => body?.startsWith(AWAITING_HUMAN_REVIEW) ?? false;

export const createAwaitingHumanReviewBody = (reason: string): string =>
  `${AWAITING_HUMAN_REVIEW}: ${reason}.`;

interface GetAwaitingHumanReviewReasonParams {
  /** the rules of the pull request's repository */
  approveOnLabelRules: ApproveOnLabel[];
  labelNames: string[];
  autoApproveLabelName: string | undefined;
  /**
   * read only when the pull request carries `autoApproveLabelName` without the
   * `autoApproveLabel` option
   */
  botPullRequestIneligibilityReason: string | null;
  /**
   * read only when the pull request carries `autoApproveLabelName`; set under
   * the `autoApproveLabel` option, it replaces `botPullRequestIneligibilityReason`
   */
  autoApproveLabelIneligibilityReason?: string | null;
  /**
   * read only when the pull request carries a label of `approveOnLabelRules`
   * and every rule of such a label sets `commitAuthorsTeams`: `null` when one
   * of them holds
   */
  commitAuthorsTeamsIneligibilityReason: string | null;
}

/**
 * Why the bot cannot approve on its own anymore, or `null` while what made it
 * approve still holds: one of the `approveOnLabel` rules, its label on a pull
 * request made and pushed by its `commitAuthorsTeams` when it sets them, or the auto-approve
 * label on a pull request of a bot that only it pushed to (renovate rebasing
 * its branch keeps it so, a person pushing a commit does not).
 */
export const getAwaitingHumanReviewReason = ({
  approveOnLabelRules,
  labelNames,
  autoApproveLabelName,
  botPullRequestIneligibilityReason,
  autoApproveLabelIneligibilityReason,
  commitAuthorsTeamsIneligibilityReason,
}: GetAwaitingHumanReviewReasonParams): string | null => {
  const labeledRules = getLabeledApproveOnLabelRules(
    approveOnLabelRules,
    labelNames,
  );
  if (labeledRules.length > 0) {
    if (labeledRules.some((rule) => !rule.commitAuthorsTeams)) return null;
    return commitAuthorsTeamsIneligibilityReason;
  }

  if (autoApproveLabelName && labelNames.includes(autoApproveLabelName)) {
    if (autoApproveLabelIneligibilityReason !== undefined) {
      return autoApproveLabelIneligibilityReason;
    }
    return botPullRequestIneligibilityReason;
  }

  const approveOnLabelNames = [
    ...new Set(approveOnLabelRules.flatMap((rule) => rule.labelNames)),
  ];
  if (approveOnLabelNames.length > 0) {
    return `the ${formatNames(approveOnLabelNames)} label was removed`;
  }

  return autoApproveLabelName
    ? `the ${formatNames([autoApproveLabelName])} label was removed`
    : "the reason to approve automatically no longer holds";
};

export type BotReviewState = "APPROVED" | "CHANGES_REQUESTED" | "DISMISSED";
export type BotReviewEvent = "APPROVE" | "DISMISS" | "REQUEST_CHANGES";

interface DecideBotReviewParams {
  /** the bot's last decision on the pull request, undefined if it never made one */
  botState: BotReviewState | undefined;
  /** whether the bot may approve a pull request it never reviewed */
  canStartApproving: boolean;
  hasHumanApproval: boolean;
  awaitingHumanReviewReason: string | null;
}

/**
 * The review the bot submits to bring its decision in line with the pull
 * request, or `null` when it already is. It only ever requests changes on a
 * pull request it approved on its own, never on one it was not involved in.
 *
 * It approves only while its reason to approve holds. A human approval only lifts its
 * request for changes, by dismissing its own review: approving would add a
 * second approval, under the app's identity, to a branch protection requiring
 * several approvals or one from someone other than the last pusher.
 */
export const decideBotReview = ({
  botState,
  canStartApproving,
  hasHumanApproval,
  awaitingHumanReviewReason,
}: DecideBotReviewParams): BotReviewEvent | null => {
  if (awaitingHumanReviewReason === null) {
    if (botState === undefined) return canStartApproving ? "APPROVE" : null;
    return botState === "APPROVED" ? null : "APPROVE";
  }
  if (botState === undefined) return null;
  if (hasHumanApproval) return botState === "DISMISSED" ? null : "DISMISS";
  return botState === "CHANGES_REQUESTED" ? null : "REQUEST_CHANGES";
};
