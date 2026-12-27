import type { ReviewflowPr } from "@reviewflow/core";
import { toFlowDatesSet } from "@reviewflow/core";
import type { PrMergeable } from "@reviewflow/modules";
import type { MongoInsertType } from "liwi-mongo";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { ExcludesFalsy } from "../../../utils/Excludes.ts";
import { readCountedApproverIds } from "../../../utils/github/pullRequest/countedApprovals.ts";
import {
  countTimesSentBack,
  toReviewDates,
} from "../../../utils/github/pullRequest/reviewDates.ts";
import { getReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import { defaultCommentBody } from "../actions/utils/body/updateBody.ts";
import {
  toLabelEmbeds,
  updateReviewflowPrLabels,
} from "../actions/utils/labels/reviewflowPrLabels.ts";
import type {
  PullRequestDataMinimumData,
  PullRequestWithDecentData,
} from "./PullRequestData.ts";
import { toBasicUser } from "./PullRequestData.ts";
import { fetchPr } from "./fetchPr.ts";
import {
  createEmptyReviews,
  groupReviewsState,
} from "./groupReviewsWithState.ts";
import {
  createReviewflowComment,
  findReviewflowComment,
  getReviewflowCommentById,
} from "./reviewflowComment.ts";

export interface CreatePrContextOptions {
  reviewflowCommentPromise?: ReturnType<typeof createReviewflowComment>;
}

export interface ReviewflowPrContext {
  reviewflowPr: ReviewflowPr;
  commentBody: string;
}

export const getInitialFlowDatesFromPullRequest = (
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
) => {
  if ("created_at" in pullRequest) {
    return {
      createdAt: new Date(pullRequest.created_at),
      openedAt: new Date(pullRequest.created_at),
      readyAt:
        "draft" in pullRequest && pullRequest.draft
          ? undefined
          : new Date(pullRequest.created_at),
      closedAt: pullRequest.closed_at
        ? new Date(pullRequest.closed_at)
        : undefined,
    };
  }
  return undefined;
};

export const getInitialFlowDatesSetFromPullRequest = (
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
): ReturnType<typeof toFlowDatesSet> | undefined => {
  const flowDates = getInitialFlowDatesFromPullRequest(pullRequest);
  return flowDates && toFlowDatesSet(flowDates);
};

export const getBranchesFromPullRequest = (
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
):
  | Pick<ReviewflowPr, "baseRef" | "baseSha" | "headRef" | "headRepoFullName">
  | undefined => {
  if (!("head" in pullRequest) || !("base" in pullRequest)) return undefined;
  const headRepo: { full_name?: string } | null | undefined =
    pullRequest.head.repo;
  const branches: NonNullable<ReturnType<typeof getBranchesFromPullRequest>> = {
    headRef: pullRequest.head.ref,
    baseRef: pullRequest.base.ref,
    baseSha: pullRequest.base.sha,
  };
  // `null`: the head repository was deleted. The minimal pull requests of
  // `check_run` payloads have a repo without `full_name`: unknown, left absent.
  if (headRepo === null) branches.headRepoFullName = null;
  else if (headRepo?.full_name) branches.headRepoFullName = headRepo.full_name;
  return branches;
};

/**
 * github fills `mergeable` asynchronously: `null` right after a push means it
 * is still computing, stored as `unknown`. Payloads without the field (the
 * minimal pull requests of `check_run`) leave the stored value alone.
 */
export const getMergeableFromPullRequest = (
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
): { mergeable: PrMergeable } | undefined => {
  if (!("mergeable" in pullRequest)) return undefined;
  if (pullRequest.mergeable == null) return { mergeable: "unknown" };
  return { mergeable: pullRequest.mergeable ? "mergeable" : "conflicting" };
};

const getCreatorFromPullRequest = (
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
): ReviewflowPr["creator"] =>
  "user" in pullRequest && pullRequest.user
    ? toBasicUser(pullRequest.user)
    : undefined;

interface FirstSeenFactsOptions {
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData;
  repoContext: RepoContext;
  reviewsState: ReviewsState;
  countedApproverIds: ReadonlySet<number>;
}

/** Of a pull request met after its opening: it may have been reviewed already. */
const getFirstSeenFacts = ({
  pullRequest,
  repoContext,
  reviewsState,
  countedApproverIds,
}: FirstSeenFactsOptions):
  | (Pick<ReviewflowPr, "sentBackCount"> & ReturnType<typeof toFlowDatesSet>)
  | undefined => {
  const flowDates = getInitialFlowDatesFromPullRequest(pullRequest);
  if (!flowDates) return undefined;

  const reviewsOptions = {
    reviews: reviewsState.submittedReviews,
    authorId: getCreatorFromPullRequest(pullRequest)?.id,
    botUsersContext: repoContext,
  };
  const sentBackCount = countTimesSentBack(reviewsOptions);
  return {
    ...toFlowDatesSet({
      ...flowDates,
      ...toReviewDates({ ...reviewsOptions, countedApproverIds }),
    }),
    ...(sentBackCount === undefined ? {} : { sentBackCount }),
  };
};

export const getReviewflowPrContext = async <T extends EventsWithRepository>(
  pullRequest: PullRequestDataMinimumData | PullRequestWithDecentData,
  context: ProbotEvent<T>,
  repoContext: RepoContext,
  reviewflowCommentPromise?: ReturnType<typeof createReviewflowComment>,
): Promise<ReviewflowPrContext> => {
  const appContext = repoContext.appContext;
  const prEmbed = {
    number: pullRequest.number,
  };

  if (reviewflowCommentPromise) {
    const comment = await reviewflowCommentPromise;
    const reviewflowPr = await appContext.mongoStores.prs.insertOne({
      account: repoContext.accountEmbed,
      repo: repoContext.repoEmbed,
      pr: prEmbed,
      commentId: Number(comment.id),
      title: "title" in pullRequest ? pullRequest.title : "Unknown Title",
      isClosed: "closed_at" in pullRequest ? !!pullRequest.closed_at : false,
      isDraft: "draft" in pullRequest && pullRequest.draft === true,
      reviews: createEmptyReviews(),
      // a new pull request has no thread yet
      unresolvedThreads: [],
      ...getBranchesFromPullRequest(pullRequest),
      ...getMergeableFromPullRequest(pullRequest),
      creator: getCreatorFromPullRequest(pullRequest),
      assignees:
        "assignees" in pullRequest && pullRequest.assignees
          ? pullRequest.assignees.filter(ExcludesFalsy).map(toBasicUser)
          : [],
      labels:
        "labels" in pullRequest ? toLabelEmbeds(pullRequest.labels) : undefined,
      ...getInitialFlowDatesSetFromPullRequest(pullRequest),
    });
    return { reviewflowPr, commentBody: comment.body! };
  }

  const existing = await appContext.mongoStores.prs.findOne({
    "account.id": repoContext.accountEmbed.id,
    "repo.id": repoContext.repoEmbed.id,
    "pr.number": prEmbed.number,
  });

  if (existing && "labels" in pullRequest) {
    await updateReviewflowPrLabels({
      appContext,
      reviewflowPr: existing,
      labels: pullRequest.labels,
    });
  }

  const readCommentAndReviews = async (): Promise<
    [
      Awaited<ReturnType<typeof findReviewflowComment>>,
      Awaited<ReturnType<typeof getReviewsState>>,
    ]
  > => {
    const fullPullRequest =
      "assignees" in pullRequest
        ? pullRequest
        : await fetchPr(context, pullRequest.number);
    return Promise.all([
      findReviewflowComment(pullRequest.number, context),
      getReviewsState(context, fullPullRequest),
    ]);
  };

  const [comment, reviewsState] = existing
    ? await Promise.all([
        getReviewflowCommentById(
          pullRequest.number,
          context,
          existing.commentId,
        ),
      ])
    : await readCommentAndReviews();

  const countedApproverIds = reviewsState
    ? await readCountedApproverIds({ context, repoContext, reviewsState })
    : new Set<number>();

  const createReviewflowPr = (
    commentId: number,
  ): MongoInsertType<ReviewflowPr> => ({
    account: repoContext.accountEmbed,
    repo: repoContext.repoEmbed,
    pr: prEmbed,
    title: "title" in pullRequest ? pullRequest.title : "Unknown Title",
    isClosed: "closed_at" in pullRequest ? !!pullRequest.closed_at : false,
    isDraft: "draft" in pullRequest && pullRequest.draft === true,
    changesInformation:
      "changed_files" in pullRequest
        ? {
            changedFiles: pullRequest.changed_files!,
            additions: pullRequest.additions!,
            deletions: pullRequest.deletions!,
            commits: pullRequest.commits!,
          }
        : undefined,
    commentId,
    reviews: groupReviewsState(reviewsState!, undefined, countedApproverIds),
    ...getBranchesFromPullRequest(pullRequest),
    ...getMergeableFromPullRequest(pullRequest),
    creator: getCreatorFromPullRequest(pullRequest),
    assignees:
      "assignees" in pullRequest && pullRequest.assignees
        ? pullRequest.assignees.filter(ExcludesFalsy).map(toBasicUser)
        : [],
    labels:
      "labels" in pullRequest ? toLabelEmbeds(pullRequest.labels) : undefined,
    ...getFirstSeenFacts({
      pullRequest,
      repoContext,
      reviewsState: reviewsState!,
      countedApproverIds,
    }),
  });

  if (!comment) {
    const newComment = await createReviewflowComment(
      pullRequest.number,
      context,
      defaultCommentBody,
    );

    if (!existing) {
      const reviewflowPr = await appContext.mongoStores.prs.insertOne(
        createReviewflowPr(Number(newComment.id)),
      );
      return { reviewflowPr, commentBody: newComment.body! };
    } else {
      await appContext.mongoStores.prs.partialUpdateByKey(existing._id, {
        $set: { commentId: Number(newComment.id) },
      });
      return { reviewflowPr: existing, commentBody: newComment.body! };
    }
  } else if (!existing) {
    const reviewflowPr = await appContext.mongoStores.prs.insertOne(
      createReviewflowPr(Number(comment.id)),
    );
    return { reviewflowPr, commentBody: comment.body! };
  }

  return { reviewflowPr: existing, commentBody: comment.body! };
};
