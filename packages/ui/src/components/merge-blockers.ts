import type {
  PullRequestDetail,
  PullRequestMergeState,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";
import { pluralOf } from "@reviewflow/sdk";

type ReviewflowBlockers = Pick<
  ReviewflowPrDetail,
  | "checks"
  | "conversationResolutionRequired"
  | "reRequestedReviewers"
  | "requestedReviewers"
  | "requestedTeams"
  | "unresolvedThreads"
>;

/** past this many failing checks, the rest are counted */
const maxCheckNames = 3;

const noMergeMethod = "The repository allows no merge method.";
/** GitHub gives no reason of its own for `blocked`: what is not known here falls back to this */
const blockedUnknown = "required reviews or checks are missing";

/** null: GitHub would take the merge. `unstable` is non-required checks failing. */
const mergeStateBlocker = (
  state: Exclude<PullRequestMergeState, "blocked">,
): string | null => {
  switch (state) {
    case "clean":
    case "hasHooks":
    case "unstable":
      return null;
    case "behind":
      return "The branch is behind its base: update it first.";
    case "dirty":
      return "The branch has conflicts that must be resolved.";
    case "draft":
      return "A draft cannot be merged.";
    case "unknown":
      return "GitHub is still computing mergeability: refresh in a moment.";
    default: {
      const unhandled: never = state;
      return unhandled;
    }
  }
};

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

/**
 * reviewflow's own required check waits on the requested reviews, even when
 * the branch protection requires none and GitHub states no review decision.
 */
const awaitedReviewsBlocker = ({
  requestedReviewers,
  reRequestedReviewers,
  requestedTeams,
}: ReviewflowBlockers): string | null => {
  const awaited = [
    ...[...requestedReviewers, ...reRequestedReviewers].map(
      (login) => `@${login}`,
    ),
    ...requestedTeams.map((team) => `the ${team} team`),
  ];
  return awaited.length === 0
    ? null
    : `a review is awaited from ${awaited.join(", ")}`;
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

export interface MergeBlockersParams {
  pullRequest: Pick<
    PullRequestDetail,
    "mergeMethods" | "mergeState" | "reviewDecision" | "reviews"
  >;
  /** null: reviewflow is not connected, has no copy, or is still being read */
  reviewflowPr: ReviewflowBlockers | null;
}

/**
 * What `blocked` waits on, as far as it can be told: the review decision from
 * GitHub, the checks and the conversations from reviewflow.
 */
const blockedFragments = ({
  pullRequest,
  reviewflowPr,
}: MergeBlockersParams): string[] => {
  const known = [
    reviewBlocker(pullRequest) ??
      (reviewflowPr === null ? null : awaitedReviewsBlocker(reviewflowPr)),
    ...(reviewflowPr === null ? [] : checksBlockers(reviewflowPr)),
    reviewflowPr === null ? null : conversationsBlocker(reviewflowPr),
  ].filter((blocker) => blocker !== null);
  return known.length === 0 ? [blockedUnknown] : known;
};

/** The merge button's `disabledReason`, in one line; null when it can be merged. */
export const mergeBlockReason = (
  params: MergeBlockersParams,
): string | null => {
  const { pullRequest } = params;
  if (pullRequest.mergeMethods.length === 0) return noMergeMethod;
  if (pullRequest.mergeState !== "blocked") {
    return mergeStateBlocker(pullRequest.mergeState);
  }
  return `Blocked: ${blockedFragments(params).join("; ")}.`;
};

const sentence = (fragment: string): string =>
  `${fragment.charAt(0).toUpperCase()}${fragment.slice(1)}.`;

/**
 * The same reasons, one sentence each, for a list, less the checks: the
 * review screen states them in their own banner. Empty when it can be merged
 * or when only the checks block it.
 */
export const mergeBlockerLines = (params: MergeBlockersParams): string[] => {
  const { pullRequest, reviewflowPr } = params;
  if (pullRequest.mergeMethods.length === 0) return [noMergeMethod];
  if (pullRequest.mergeState !== "blocked") {
    const blocker = mergeStateBlocker(pullRequest.mergeState);
    return blocker === null ? [] : [blocker];
  }
  const checks = reviewflowPr === null ? [] : checksBlockers(reviewflowPr);
  return blockedFragments(params)
    .filter((fragment) => !checks.includes(fragment))
    .map(sentence);
};
