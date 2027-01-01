import type { ReviewflowPr } from "@reviewflow/core";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext";
import { ExcludesFalsy } from "../../../utils/Excludes.ts";
import { getReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import { excludeDeclinedReviewers } from "./utils/excludeDeclinedReviewers.ts";
import {
  checkIsMissingRestrictedApprobation,
  getRestrictedReviewersToRequest,
} from "./utils/restrictedApprobation.ts";

interface RequestRestrictedApprovalReviewersOptions<
  Name extends EventsWithRepository,
> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<Name>;
  repoContext: RepoContext;
  reviewflowPr: ReviewflowPr;
}

// asking github for the review makes the wait visible in the review step and in the pull
// request itself, instead of automerge silently waiting for an approbation nobody asked for
export const requestRestrictedApprovalReviewers = async <
  Name extends EventsWithRepository,
>({
  pullRequest,
  context,
  repoContext,
  reviewflowPr,
}: RequestRestrictedApprovalReviewersOptions<Name>): Promise<void> => {
  const reviewers = getRestrictedReviewersToRequest({
    restrictAutoMergeTo: repoContext.options.restrictAutoMergeTo,
    authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
    requestedReviewerIds: (pullRequest.requested_reviewers ?? [])
      .filter(ExcludesFalsy)
      .map((reviewer) => ("id" in reviewer ? Number(reviewer.id) : undefined))
      .filter(ExcludesFalsy),
  });

  if (reviewers.length === 0) return;

  // requesting a review from someone who already approved dismisses that approbation, so
  // reviewflowPr reviews being outdated must not lead to asking again, unless
  // someone else pushed since
  const { reviewersWithState } = await getReviewsState(context, pullRequest);
  const awaitedReviewers = reviewers.filter(
    ({ id }) =>
      !reviewersWithState.some(
        (reviewer) =>
          reviewer.id === id &&
          reviewer.state === "APPROVED" &&
          !checkIsMissingRestrictedApprobation({
            restrictAutoMergeTo: repoContext.options.restrictAutoMergeTo,
            authorId: undefined,
            approvals: [{ userId: id, at: reviewer.review?.endedAt }],
            lastPushes: reviewflowPr.lastPushes,
            isAutoApprovedForHead: false,
          }),
      ),
  );
  const remainingReviewers = await excludeDeclinedReviewers(
    repoContext,
    reviewflowPr,
    awaitedReviewers,
  );
  const reviewersToRequest = remainingReviewers.map(({ login }) => login);

  if (reviewersToRequest.length === 0) return;

  try {
    await context.octokit.rest.pulls.requestReviewers(
      context.repo({
        pull_number: pullRequest.number,
        reviewers: reviewersToRequest,
      }),
    );
  } catch (error) {
    // a login can be a bot or not have access to the repository
    context.log.error(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        err: error,
      },
      `Could not request review from: ${reviewersToRequest.join(", ")}`,
    );
  }
};
