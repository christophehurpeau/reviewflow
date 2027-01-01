import type {
  PrBucket,
  PrCheckRun,
  PrCommitStatus,
  PrDetail,
  PrDetailChecks,
  PrReviewer,
  PrReviewerState,
  PrState,
} from "@reviewflow/modules";
import {
  isMergeOffered,
  isReviewRequestOffered,
  prBucketsInOrder,
} from "@reviewflow/modules";
import { Query } from "mingo";
import { isPassedCheckConclusion } from "../checksAndStatuses/getFailedOrWaitingChecksAndStatuses.ts";
import type { AccountInfo } from "../models/AccountInfo.ts";
import type { ReviewerRequest } from "../models/ReviewerRequest.ts";
import type { ReviewerReview } from "../models/ReviewerReview.ts";
import type { ReviewflowPr } from "../mongo.ts";
import type { PrAccountOptions } from "../prAccountOptions.ts";
import { prAccountOptionsOf } from "../prAccountOptions.ts";
import type { PrBucketContext } from "../prBucketCriteria.ts";
import { buildPrBucketQuery } from "../prBucketCriteria.ts";
import { getReviewDeclineState, isDeclinable } from "./reviewDeclineState.ts";
import { getReviewProgress } from "./reviewProgress.ts";
import type { PrChecksAndStatuses } from "./toPrSummary.ts";
import {
  readPrChecksAndStatuses,
  toChecksSummary,
  toPrSummary,
} from "./toPrSummary.ts";

const toIso = (date: Date | undefined): string | null =>
  date ? date.toISOString() : null;

/** a document closed without `isMerged` predates it: unknown, not "closed" */
const toState = ({
  isClosed,
  isDraft,
  isMerged,
}: ReviewflowPr): PrState | null => {
  if (!isClosed) return isDraft ? "draft" : "open";
  if (isMerged === undefined) return null;
  return isMerged ? "merged" : "closed";
};

const toDetailChecks = (
  checksAndStatuses: PrChecksAndStatuses,
): PrDetailChecks => {
  const { checksConclusionRecord, statusesConclusionRecord, result } =
    checksAndStatuses;
  const checks = Object.values(checksConclusionRecord);
  const statuses = Object.values(statusesConclusionRecord);

  return {
    ...toChecksSummary(checksAndStatuses),
    passed:
      checks.filter(
        ({ conclusion }) =>
          conclusion != null && isPassedCheckConclusion(conclusion),
      ).length + statuses.filter(({ state }) => state === "success").length,
    failed: result.failedChecks.length + result.failedStatuses.length,
    pending: result.pendingChecks.length + result.pendingStatuses.length,
    checkRuns: checks
      .map((checkRun): PrCheckRun => ({
        name: checkRun.name,
        status: checkRun.status ?? null,
        conclusion: checkRun.conclusion ?? null,
        title: checkRun.title ?? null,
        detailsUrl: checkRun.details_url ?? null,
      }))
      .toSorted((a, b) => a.name.localeCompare(b.name)),
    statuses: statuses
      .map((status): PrCommitStatus => ({
        context: status.context,
        state: status.state,
        description: status.description ?? null,
        targetUrl: status.target_url ?? null,
      }))
      .toSorted((a, b) => a.context.localeCompare(b.context)),
  };
};

const toReviewers = ({ reviews, creator }: ReviewflowPr): PrReviewer[] => {
  const reviewedById = new Map<number, ReviewerReview>(
    reviews?.reviewed?.map((review) => [review.id, review]),
  );

  const toReviewer = (
    { id, login, avatar_url: avatarUrl }: AccountInfo,
    state: PrReviewerState,
    requestedAt?: ReviewerRequest["requestedAt"],
  ): PrReviewer => ({
    id,
    login,
    avatarUrl: avatarUrl ?? null,
    state,
    submittedAt: toIso(reviewedById.get(id)?.submittedAt),
    requestedAt: toIso(requestedAt),
  });

  const reviewers = [
    ...(reviews?.reviewRequested ?? []).map((request) =>
      toReviewer(
        request,
        reviewedById.has(request.id) ? "reRequested" : "requested",
        request.requestedAt,
      ),
    ),
    ...(reviews?.approved ?? []).map((user) => toReviewer(user, "approved")),
    ...(reviews?.changesRequested ?? []).map((user) =>
      toReviewer(user, "changesRequested"),
    ),
    ...(reviews?.commented ?? []).map((user) => toReviewer(user, "commented")),
    ...(reviews?.dismissed ?? []).map((user) => toReviewer(user, "dismissed")),
  ];

  // replying in a review thread records the author as a reviewer
  return reviewers.filter(({ id }) => id !== creator?.id);
};

/**
 * Builds the converter for one reader: the bucket criteria depend on who asks,
 * so they are compiled once and evaluated on each document rather than
 * written a second time.
 */
export const createToPrDetail = (
  viewer: PrBucketContext,
  accountsOptions: Readonly<Record<number, PrAccountOptions>>,
): ((pr: ReviewflowPr) => PrDetail) => {
  const bucketQueries = prBucketsInOrder.map((bucket): [PrBucket, Query] => [
    bucket,
    new Query(
      buildPrBucketQuery(bucket, viewer).criteria as Record<string, unknown>,
    ),
  ]);

  const teamIdsByAccountId = new Map(
    viewer.accounts.map(({ accountId, teams = [] }) => [
      accountId,
      teams.map(({ id }) => id),
    ]),
  );

  return (pr) => {
    const options = prAccountOptionsOf(accountsOptions, pr.account.id);
    const prSummary = toPrSummary(pr, options);
    const {
      checks: summaryChecks,
      openedAt,
      approvedAt,
      closedAt,
      isMerged,
      canEnableAutoMerge,
      autoMergeSkipCi,
      isReadyToMerge,
      reviewersToAskAgain,
      ...summary
    } = prSummary;

    return {
      ...summary,
      accountId: pr.account.id,
      repoId: pr.repo.id,
      ownerRepo: `${pr.account.login}/${pr.repo.name}`,

      baseRef: pr.baseRef ?? null,
      headSha: pr.headSha ?? null,
      baseSha: pr.baseSha ?? null,
      headRepoFullName: pr.headRepoFullName ?? null,

      state: toState(pr),
      mergeable: pr.mergeable ?? "unknown",

      flowDates: {
        createdAt: toIso(pr.flowDates?.createdAt),
        openedAt: toIso(pr.flowDates?.openedAt),
        readyAt: toIso(pr.flowDates?.readyAt),
        reviewStartedAt: toIso(pr.flowDates?.reviewStartedAt),
        firstReviewedAt: toIso(pr.flowDates?.firstReviewedAt),
        approvedAt: toIso(pr.flowDates?.approvedAt),
        closedAt: toIso(pr.flowDates?.closedAt),
        lastPushedAt: toIso(pr.flowDates?.lastPushedAt),
        lastReviewSubmittedAt: toIso(pr.flowDates?.lastReviewSubmittedAt),
        lastCommentActivityAt: toIso(pr.flowDates?.lastCommentActivityAt),
        lastReviewCommentActivityAt: toIso(
          pr.flowDates?.lastReviewCommentActivityAt,
        ),
        lastBodyEditedAt: toIso(pr.flowDates?.lastBodyEditedAt),
      },

      reviewers: toReviewers(pr),

      checks: toDetailChecks(
        readPrChecksAndStatuses(pr, options.checksAllowedToFail),
      ),

      myBuckets: bucketQueries
        .filter(([, query]) =>
          query.test(pr as unknown as Record<string, unknown>),
        )
        .map(([bucket]) => bucket),

      viewerState: {
        reviewProgress: getReviewProgress(pr, viewer.userId),
        canDeclineReview: isDeclinable(
          getReviewDeclineState(
            pr,
            viewer.userId,
            teamIdsByAccountId.get(pr.account.id) ?? [],
          ),
        ),
        canMerge: isMergeOffered(prSummary, viewer.userId),
        canRequestReviewAgain: isReviewRequestOffered(prSummary, viewer.userId),
      },

      updatedAt: pr.updated.toISOString(),
    };
  };
};
