import type {
  PrChecksSummary,
  PrStatusLink,
  PrSummary,
  PrUserSummary,
} from "@reviewflow/modules";
import { isBotUser } from "../botUsers.ts";
import { buildPullRequestUrl } from "../buildPullRequestUrl.ts";
import type { FailedOrWaitingChecksAndStatuses } from "../checksAndStatuses/getFailedOrWaitingChecksAndStatuses.ts";
import { getFailedOrWaitingChecksAndStatuses } from "../checksAndStatuses/getFailedOrWaitingChecksAndStatuses.ts";
import type { AccountInfo } from "../models/AccountInfo.ts";
import type { ChecksAndStatuses } from "../models/ChecksAndStatuses.ts";
import type { ReviewflowStatus } from "../models/ReviewflowStatus.ts";
import type { ReviewflowPr } from "../mongo.ts";
import type { PrAccountOptions } from "../prAccountOptions.ts";
import { isReadyToMerge } from "./isReadyToMerge.ts";
import { getReviewDeclineState, isDeclinable } from "./reviewDeclineState.ts";
import { getReviewProgress } from "./reviewProgress.ts";
import { getReviewersToAskAgain } from "./reviewersToAskAgain.ts";

export interface PrChecksAndStatuses extends ChecksAndStatuses {
  result: FailedOrWaitingChecksAndStatuses;
}

/** the stored records, read with the account's checks allowed to fail */
export const readPrChecksAndStatuses = (
  { checksConclusion, statusesConclusion }: ReviewflowPr,
  checksAllowedToFail: readonly string[],
): PrChecksAndStatuses => {
  const checksConclusionRecord = checksConclusion ?? {};
  const statusesConclusionRecord = statusesConclusion ?? {};

  return {
    checksConclusionRecord,
    statusesConclusionRecord,
    result: getFailedOrWaitingChecksAndStatuses(
      { checksConclusionRecord, statusesConclusionRecord },
      checksAllowedToFail,
    ),
  };
};

export const toChecksSummary = ({
  checksConclusionRecord,
  statusesConclusionRecord,
  result,
}: PrChecksAndStatuses): PrChecksSummary => {
  const {
    failedChecks,
    failedChecksAndStatuses,
    failedStatuses,
    pendingChecks,
    pendingStatuses,
    state,
  } = result;

  const failedNames = [...failedChecks, ...failedStatuses];
  const runningCount = pendingChecks.length + pendingStatuses.length;

  const hasNoCheckNorStatus =
    Object.keys(checksConclusionRecord).length === 0 &&
    Object.keys(statusesConclusionRecord).length === 0;

  const conclusion = (() => {
    if (hasNoCheckNorStatus) return "unknown";
    if (state === "failed") return "failed";
    return state === "pending" ? "in-progress" : "passed";
  })();

  return {
    conclusion,
    runningCount,
    failedNames,
    failedChecksAndStatuses,
  };
};

const hasLintFailure = ({ lintStatuses }: ReviewflowPr): boolean =>
  lintStatuses?.some(({ status }) => status.type === "failure") ?? false;

const markdownLinkRegExp = /^\[(?<label>[^\]]+)\]\(\S+\)$/;

/**
 * A status carrying a url is worth linking to, whatever it means. Its summary is
 * the only place a short label lives: the account configs write it as a markdown
 * link whose text is the ticket or issue key, while the title is prose meant for
 * the github check.
 */
const toStatusLinkLabel = ({ summary, title }: ReviewflowStatus["status"]) =>
  markdownLinkRegExp.exec(summary)?.groups?.label ?? title;

/**
 * A status only links somewhere when it carries a url. Statuses are written with
 * an explicit `url: undefined` when they have none, which mongo stores as null,
 * so an empty url is anything falsy rather than a missing key.
 */
const toStatusLinks = ({ lintStatuses }: ReviewflowPr): PrStatusLink[] =>
  lintStatuses?.flatMap(({ name, status }) =>
    status.url
      ? [
          {
            name,
            label: toStatusLinkLabel(status),
            url: status.url,
            type: status.type,
          },
        ]
      : [],
  ) ?? [];

/** documents written before a field existed reach this without it */
const toUserSummaries = (users: AccountInfo[] | undefined): PrUserSummary[] =>
  users?.map(({ id, login, avatar_url: avatarUrl }) =>
    avatarUrl === undefined ? { id, login } : { id, login, avatarUrl },
  ) ?? [];

/**
 * A review asked of someone who already reviewed this pull request is a
 * different thing to ask than a first review, and the reviews groups only hold
 * the state each person is in now: `reviewed` is what remembers the rest.
 */
const selectRequestedReviewers = (
  { reviews }: ReviewflowPr,
  reviewedBefore: boolean,
): AccountInfo[] =>
  (reviews?.reviewRequested ?? []).filter(
    ({ id }) =>
      (reviews?.reviewed?.some((review) => review.id === id) ?? false) ===
      reviewedBefore,
  );

export type PrSummaryWithoutAutoMerge = Omit<
  PrSummary,
  | "autoMergeSkipCi"
  | "canEnableAutoMerge"
  | "isReadyToMerge"
  | "reviewersToAskAgain"
  | "viewerCanDecline"
  | "viewerReviewProgress"
>;

/** what a pull request shows without its account's labels */
export const toPrSummaryWithoutAutoMerge = (
  pr: ReviewflowPr,
  checksAllowedToFail: readonly string[],
): PrSummaryWithoutAutoMerge => ({
  _id: pr._id,
  orgLogin: pr.account.login,
  repoName: pr.repo.name,
  number: pr.pr.number,
  title: pr.title,
  url: buildPullRequestUrl(pr),
  headRef: pr.headRef ?? null,
  headSha: pr.headSha ?? null,
  isDraft: pr.isDraft,
  checks: toChecksSummary(readPrChecksAndStatuses(pr, checksAllowedToFail)),
  lintFailed: hasLintFailure(pr),
  statusLinks: toStatusLinks(pr),
  labels:
    pr.labels?.map(({ id, name, color, description }) => ({
      id,
      name,
      color: color ?? null,
      description: description ?? null,
    })) ?? [],
  reviewState: pr.reviewState ?? null,
  approvedBy: toUserSummaries(pr.reviews?.approved),
  changesRequestedBy: toUserSummaries(pr.reviews?.changesRequested),
  requestedReviewers: toUserSummaries(selectRequestedReviewers(pr, false)),
  reRequestedReviewers: toUserSummaries(selectRequestedReviewers(pr, true)),
  requestedTeams:
    pr.reviews?.teamReviewRequested?.map(({ name }) => name) ?? [],
  assignees:
    pr.assignees?.map(({ id, login, avatar_url: avatarUrl }) => ({
      id,
      login,
      avatarUrl,
    })) ?? [],
  creator: pr.creator
    ? {
        id: pr.creator.id,
        login: pr.creator.login,
        avatarUrl: pr.creator.avatar_url,
      }
    : undefined,
  changes: pr.changesInformation && {
    changedFiles: pr.changesInformation.changedFiles,
    additions: pr.changesInformation.additions,
    deletions: pr.changesInformation.deletions,
    commits: pr.changesInformation.commits ?? null,
  },
  unresolvedThreads: pr.unresolvedThreads?.length ?? null,
  openedAt: pr.flowDates?.openedAt,
  approvedAt: pr.flowDates?.approvedAt,
  closedAt: pr.isClosed ? pr.flowDates?.closedAt : undefined,
  isMerged: pr.isMerged,
});

/**
 * The automerge label is on the pull request from a request (label, checkbox)
 * to its end, and the bot mirrors it on a GitHub auto-merge set by anyone.
 * Without that label in the account's labels, reviewflow cannot tell.
 */
const canEnableAutoMerge = (
  pr: ReviewflowPr,
  automergeLabelName: string | null,
): boolean =>
  !pr.isClosed &&
  !pr.isDraft &&
  pr.autoMergeCommitMessage !== undefined &&
  automergeLabelName !== null &&
  !(pr.labels ?? []).some(({ name }) => name === automergeLabelName);

const autoMergeSkipCi = (
  pr: ReviewflowPr,
  skipCiLabelName: string | null,
): PrSummary["autoMergeSkipCi"] => {
  if (skipCiLabelName === null) return null;
  return (pr.labels ?? []).some(({ name }) => name === skipCiLabelName)
    ? "on"
    : "available";
};

/** who reads the summary, with their teams in the account of the pull request */
export interface PrSummaryViewer {
  id: number;
  teamIds: readonly number[];
}

export const toPrSummary = (
  pr: ReviewflowPr,
  {
    automergeLabel,
    botUsers,
    checksAllowedToFail,
    skipCiLabel,
  }: PrAccountOptions,
  viewer?: PrSummaryViewer,
): PrSummary => ({
  ...toPrSummaryWithoutAutoMerge(pr, checksAllowedToFail),
  canEnableAutoMerge: canEnableAutoMerge(pr, automergeLabel),
  autoMergeSkipCi: autoMergeSkipCi(pr, skipCiLabel),
  isReadyToMerge: isReadyToMerge({
    pr,
    isAutomergeLabel: ({ name }) => name === automergeLabel,
  }),
  reviewersToAskAgain: toUserSummaries(
    getReviewersToAskAgain(pr).filter((user) => !isBotUser(botUsers, user)),
  ),
  ...(viewer && {
    viewerReviewProgress: getReviewProgress(pr, viewer.id),
    viewerCanDecline: isDeclinable(
      getReviewDeclineState(pr, viewer.id, viewer.teamIds),
    ),
  }),
});
