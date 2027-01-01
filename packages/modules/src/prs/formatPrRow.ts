import type {
  PrChangesSummary,
  PrChecksSummary,
  PrFailedCheck,
  PrSummary,
  PrUserSummary,
} from "./Pr.ts";
import { splitFailedCheckNames } from "./formatFailedCheckNames.ts";

/**
 * Someone else's pull request requests a review, your own waits for one, so the
 * section the row sits in decides the verb.
 */
export type ReviewRequestVerb = "awaiting" | "requested";

/**
 * A section title already states the bucket every row in it belongs to, so a row
 * repeats neither the draft state nor a green build where that is the point of
 * the section.
 */
export interface PrRowDisplayOptions {
  /** rendered as the viewer rather than as one more login */
  currentUserLogin?: string;
  /** how the viewer is named; slack italicises it */
  selfLabel?: string;
  showDraft?: boolean;
  showPassedChecks?: boolean;
  /**
   * Whether the reviewers asked again join the ones awaited; off where the
   * section title already says every row in it was asked again.
   */
  showReRequests?: boolean;
  reviewRequestVerb?: ReviewRequestVerb;
  /** how a check name reads in `failed`: slack renders it as linked code */
  wrapCheckName?: (name: string, url: string | null) => string;
  /** slack reads markup in a team name, the webapp none */
  escapeTeamName?: (name: string) => string;
}

export type PrRowFailedPart = PrFailedCheck | string;

/**
 * The four slots a row states about a pull request, each carrying its own
 * emphasis: the webapp gives the first two an accent, slack bolds the first.
 */
export interface PrRowStatus {
  failed: string;
  /** `failed` with each check apart, for a surface to link it */
  failedParts: PrRowFailedPart[];
  changesRequested: string | undefined;
  isDraft: boolean;
  rest: string;
}

const pluralize = (count: number, word: string): string =>
  `${count} ${word}${count > 1 ? "s" : ""}`;

export const joinSegments = (segments: (string | undefined)[]): string =>
  segments.filter((segment) => segment !== undefined).join(" · ");

/**
 * The file count and the diff read as one segment of a `·` separated line, so
 * they cannot be separated by a `·` of their own.
 */
export const formatPrChanges = ({
  changedFiles,
  additions,
  deletions,
}: PrChangesSummary): string =>
  `${pluralize(changedFiles, "file")} (+${additions} −${deletions})`;

type PrFlowDates = Pick<
  PrSummary,
  "approvedAt" | "closedAt" | "isMerged" | "openedAt"
>;

const selectPrFlowDate = ({
  approvedAt,
  closedAt,
  isMerged,
  openedAt,
}: PrFlowDates): { verb: string; date: Date } | undefined => {
  if (closedAt) return { verb: isMerged ? "merged" : "closed", date: closedAt };
  if (approvedAt) return { verb: "approved", date: approvedAt };
  return openedAt ? { verb: "opened", date: openedAt } : undefined;
};

export const formatPrFlowDate = (dates: PrFlowDates): string | undefined => {
  const flowDate = selectPrFlowDate(dates);
  if (!flowDate) return undefined;

  return `${flowDate.verb} ${flowDate.date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  })}`;
};

interface FormatLoginsOptions {
  currentUserLogin: string | undefined;
  selfLabel: string;
}

const formatLogins = (
  users: PrUserSummary[],
  { currentUserLogin, selfLabel }: FormatLoginsOptions,
): string =>
  users
    .map(({ login }) => (login === currentUserLogin ? selfLabel : `@${login}`))
    .join(", ");

const toFailedChecks = ({
  failedNames,
  failedChecksAndStatuses,
}: PrChecksSummary): PrFailedCheck[] =>
  failedChecksAndStatuses ?? failedNames.map((name) => ({ name, url: null }));

const toFailedChecksParts = (
  failedChecks: PrFailedCheck[],
): PrRowFailedPart[] => {
  if (failedChecks.length === 0) return [];

  const { names, remaining } = splitFailedCheckNames(failedChecks);
  return [
    `${failedChecks.length > 1 ? "checks" : "check"} failed: `,
    ...names.flatMap((check, index) => (index === 0 ? [check] : [", ", check])),
    ...(remaining > 0 ? [` +${remaining}`] : []),
  ];
};

const toFailedParts = (
  checks: PrChecksSummary,
  lintFailed: boolean,
): PrRowFailedPart[] => {
  const checksParts = toFailedChecksParts(toFailedChecks(checks));
  if (!lintFailed) return checksParts;
  if (checksParts.length === 0) return ["pr lint failed"];
  return [...checksParts, " · ", "pr lint failed"];
};

/**
 * A pull request without any check reports nothing, and a green one only where
 * the section it sits under does not already imply it.
 */
const formatChecks = (
  { conclusion, runningCount }: PrChecksSummary,
  showPassedChecks: boolean,
): string | undefined => {
  if (conclusion === "in-progress") {
    return `${pluralize(runningCount, "check")} running`;
  }
  if (conclusion === "passed" && showPassedChecks) return "checks passed";
  return undefined;
};

interface FormatReviewRequestsOptions extends FormatLoginsOptions {
  verb: ReviewRequestVerb;
  showReRequests: boolean;
  escapeTeamName: (name: string) => string;
}

/**
 * Everyone the review still waits on, whether they were asked once or asked
 * again: the row states who is expected, and the distinction only matters to
 * the section a pull request is filed under.
 */
const formatReviewRequests = (
  {
    requestedReviewers,
    reRequestedReviewers,
    requestedTeams,
  }: Pick<
    PrSummary,
    "reRequestedReviewers" | "requestedReviewers" | "requestedTeams"
  >,
  {
    verb,
    showReRequests,
    escapeTeamName,
    ...loginsOptions
  }: FormatReviewRequestsOptions,
): string | undefined => {
  const reviewers = [
    ...requestedReviewers,
    ...(showReRequests ? reRequestedReviewers : []),
  ];
  if (reviewers.length === 0 && requestedTeams.length === 0) return undefined;

  return `${verb} ${[
    formatLogins(reviewers, loginsOptions),
    ...requestedTeams.map((team) => `#${escapeTeamName(team)}`),
  ]
    .filter(Boolean)
    .join(", ")}`;
};

export const selectPrRowStatus = (
  pr: Omit<
    PrSummary,
    | "autoMergeSkipCi"
    | "canEnableAutoMerge"
    | "isReadyToMerge"
    | "reviewersToAskAgain"
  >,
  {
    currentUserLogin,
    selfLabel = "you",
    showDraft = true,
    showPassedChecks = true,
    showReRequests = true,
    reviewRequestVerb = "awaiting",
    wrapCheckName = (name) => name,
    escapeTeamName = (name) => name,
  }: PrRowDisplayOptions = {},
): PrRowStatus => {
  const loginsOptions: FormatLoginsOptions = { currentUserLogin, selfLabel };

  const failedParts = toFailedParts(pr.checks, pr.lintFailed);

  return {
    failed: failedParts
      .map((part) =>
        typeof part === "string" ? part : wrapCheckName(part.name, part.url),
      )
      .join(""),
    failedParts,
    changesRequested:
      pr.changesRequestedBy.length > 0
        ? `changes requested by ${formatLogins(pr.changesRequestedBy, loginsOptions)}`
        : undefined,
    isDraft: showDraft && pr.isDraft,
    rest: joinSegments([
      formatChecks(pr.checks, showPassedChecks),
      pr.approvedBy.length > 0
        ? `approved by ${formatLogins(pr.approvedBy, loginsOptions)}`
        : undefined,
      pr.unresolvedThreads
        ? pluralize(pr.unresolvedThreads, "unresolved thread")
        : undefined,
      formatReviewRequests(pr, {
        ...loginsOptions,
        verb: reviewRequestVerb,
        showReRequests,
        escapeTeamName,
      }),
    ]),
  };
};
