import type { ApproveOnLabel } from "@reviewflow/core";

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

const formatNames = (names: string[]): string =>
  names.map((name) => `\`${name}\``).join(" or ");

interface GetAwaitingHumanReviewReasonParams {
  approveOnLabel: ApproveOnLabel | undefined;
  repositoryName: string;
  labelNames: string[];
  autoApproveLabelName: string | undefined;
  /** read only when the pull request carries `autoApproveLabelName` */
  areCommitsAllMadeByBots: boolean;
  /**
   * read only when the pull request carries `autoApproveLabelName`; set under
   * the `autoApproveLabel` config, it replaces `areCommitsAllMadeByBots`
   */
  autoApproveLabelIneligibilityReason?: string | null;
  /**
   * read only when the pull request carries an `approveOnLabel` label and
   * `approveOnLabel.commitAuthorsTeams` is set
   */
  areCommitsAllMadeByCommitAuthorsTeams: boolean;
}

/**
 * Why the bot cannot approve on its own anymore, or `null` while what made it
 * approve still holds: one of the `approveOnLabel` labels, on a pull request
 * whose commits all come from `commitAuthorsTeams` when it is set, or the
 * auto-approve label on a pull request whose commits all come from bots
 * (renovate rebasing its branch keeps it so, a person pushing a commit does
 * not).
 */
export const getAwaitingHumanReviewReason = ({
  approveOnLabel,
  repositoryName,
  labelNames,
  autoApproveLabelName,
  areCommitsAllMadeByBots,
  autoApproveLabelIneligibilityReason,
  areCommitsAllMadeByCommitAuthorsTeams,
}: GetAwaitingHumanReviewReasonParams): string | null => {
  const approveOnLabelNames =
    approveOnLabel?.repositoryNames.includes(repositoryName) === true
      ? approveOnLabel.labelNames
      : [];

  if (approveOnLabelNames.some((name) => labelNames.includes(name))) {
    const commitAuthorsTeams = approveOnLabel?.commitAuthorsTeams;
    if (!commitAuthorsTeams || areCommitsAllMadeByCommitAuthorsTeams) {
      return null;
    }
    return `commits not made by a member of the ${formatNames(commitAuthorsTeams)} team were pushed`;
  }

  if (autoApproveLabelName && labelNames.includes(autoApproveLabelName)) {
    if (autoApproveLabelIneligibilityReason !== undefined) {
      return autoApproveLabelIneligibilityReason;
    }
    return areCommitsAllMadeByBots
      ? null
      : "commits not made by a bot were pushed";
  }

  if (approveOnLabelNames.length > 0) {
    return `the ${formatNames(approveOnLabelNames)} label was removed`;
  }

  return autoApproveLabelName
    ? `the ${formatNames([autoApproveLabelName])} label was removed`
    : "the reason to approve automatically no longer holds";
};

export type BotReviewState = "APPROVED" | "CHANGES_REQUESTED" | "DISMISSED";
export type BotReviewEvent = "APPROVE" | "REQUEST_CHANGES";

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
 */
export const decideBotReview = ({
  botState,
  canStartApproving,
  hasHumanApproval,
  awaitingHumanReviewReason,
}: DecideBotReviewParams): BotReviewEvent | null => {
  const shouldApprove = hasHumanApproval || awaitingHumanReviewReason === null;

  if (botState === undefined) {
    return canStartApproving && shouldApprove ? "APPROVE" : null;
  }
  if (shouldApprove) return botState === "APPROVED" ? null : "APPROVE";
  return botState === "CHANGES_REQUESTED" ? null : "REQUEST_CHANGES";
};
