import type { PullRequestDetail, ReviewflowPrDetail } from "@reviewflow/sdk";
import { pluralOf } from "@reviewflow/sdk";

type ReviewflowBlockers = Pick<
  ReviewflowPrDetail,
  "checks" | "conversationResolutionRequired" | "unresolvedThreads"
>;

/** past this many failing checks, the rest are counted */
const maxCheckNames = 3;

const reviewBlocker = ({
  reviewDecision,
  reviews,
}: Pick<PullRequestDetail, "reviewDecision" | "reviews">): string | null => {
  if (reviewDecision === "reviewRequired") {
    return "an approving review is required";
  }
  if (reviewDecision !== "changesRequested") return null;
  const requesters = reviews
    .filter(({ state }) => state === "changesRequested")
    .map(({ author }) => `@${author}`);
  return requesters.length === 0
    ? "changes are requested"
    : `changes requested by ${requesters.join(", ")}`;
};

const failingChecksBlocker = (names: readonly string[]): string => {
  const shown = names.slice(0, maxCheckNames).join(", ");
  const more =
    names.length > maxCheckNames
      ? ` +${String(names.length - maxCheckNames)}`
      : "";
  return `${pluralOf(names.length, "check")} failing: ${shown}${more}`;
};

/** reviewflow's verdict, which leaves out the checks allowed to fail. */
const checksBlockers = ({ checks }: ReviewflowBlockers): string[] => {
  if (checks.conclusion === "failed" && checks.failedNames.length > 0) {
    return [failingChecksBlocker(checks.failedNames)];
  }
  if (checks.conclusion === "inProgress" && checks.running > 0) {
    return [`${pluralOf(checks.running, "check")} still running`];
  }
  return [];
};

const conversationsBlocker = ({
  conversationResolutionRequired,
  unresolvedThreads,
}: ReviewflowBlockers): string | null =>
  conversationResolutionRequired === true &&
  unresolvedThreads !== null &&
  unresolvedThreads > 0
    ? `${pluralOf(unresolvedThreads, "unresolved conversation")} (the base branch requires them resolved)`
    : null;

export interface BlockedMergeReasonParams {
  pullRequest: Pick<PullRequestDetail, "reviewDecision" | "reviews">;
  /** null: reviewflow is not connected, has no copy, or is still being read */
  reviewflowPr: ReviewflowBlockers | null;
}

/**
 * Why GitHub's `blocked` refuses the merge, as far as it can be told: the
 * review decision from GitHub, the checks and the conversations from
 * reviewflow. GitHub gives no reason of its own, so what is not known here
 * (signed commits, deployments, a merge queue) falls back to a generic one.
 */
export const blockedMergeReason = ({
  pullRequest,
  reviewflowPr,
}: BlockedMergeReasonParams): string => {
  const blockers = [
    reviewBlocker(pullRequest),
    ...(reviewflowPr === null ? [] : checksBlockers(reviewflowPr)),
    reviewflowPr === null ? null : conversationsBlocker(reviewflowPr),
  ].filter((blocker) => blocker !== null);
  if (blockers.length === 0) {
    return "Blocked: required reviews or checks are missing.";
  }
  return `Blocked: ${blockers.join("; ")}.`;
};
