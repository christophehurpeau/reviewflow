import type { AccountInfo, ReviewerReview, TeamInfo } from "@reviewflow/core";
import type { EventsWithRepository } from "../../../context/repoContext";
import type { PullRequestWithDecentData } from "../../../events/pr-handlers/utils/PullRequestData";
import type { ProbotEvent } from "../../../events/probot-types";
import { ExcludesFalsy } from "../../Excludes.ts";
import { isThisBotLogin } from "../isBotUser.ts";

type ReviewState =
  | "APPROVED"
  | "CHANGES_REQUESTED"
  | "DISMISSED"
  | "REVIEW_REQUESTED";

export type Reviewer = AccountInfo;

export interface ReviewerWithState extends Reviewer {
  state?: ReviewState; // state can be undefined if the user only commented
  /**
   * The review they submitted, absent for a reviewer who was only asked and
   * never submitted anything. A review request overrides `state`, so this is
   * the only thing left telling a first review apart from one asked again.
   */
  review?: Omit<ReviewerReview, "id" | "login">;
  /** their association with the repository when they submitted `state` */
  authorAssociation?: string;
}

export interface ReviewsState {
  reviewersWithState: ReviewerWithState[];
  requestedReviewers: AccountInfo[];
  requestedTeam: TeamInfo[];
}

const TRUSTED_AUTHOR_ASSOCIATIONS = new Set([
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
]);

export const isTrustedAuthorAssociation = (
  authorAssociation: string | undefined,
): boolean =>
  authorAssociation !== undefined &&
  TRUSTED_AUTHOR_ASSOCIATIONS.has(authorAssociation);

/**
 * Without a branch protection requiring reviews, github merges whatever
 * reviewflow decides, so an approval from someone with no access to the
 * repository must not count. Among apps, only reviewflow's own approval does.
 */
export const isApprovalCounted = (
  reviewer: Pick<ReviewerWithState, "login" | "type" | "authorAssociation">,
): boolean => {
  if (reviewer.type === "Bot") return isThisBotLogin(reviewer.login);
  return isTrustedAuthorAssociation(reviewer.authorAssociation);
};

export const getReviewsState = async <EventName extends EventsWithRepository>(
  context: ProbotEvent<EventName>,
  pullRequest: PullRequestWithDecentData,
): Promise<ReviewsState> => {
  /** keyed on everyone who reviewed or was asked to, in that order */
  const reviewersById = new Map<number, ReviewerWithState>();

  // in chronological order
  await context.octokit.paginate(
    context.octokit.rest.pulls.listReviews,
    context.repo({ page: undefined, pull_number: pullRequest.number }),
    ({ data: reviews }) => {
      reviews.forEach((review) => {
        if (!review.user) return;
        const userId = Number(review.user.id);
        let reviewer = reviewersById.get(userId);
        if (!reviewer) {
          reviewer = {
            id: userId,
            login: review.user.login,
            type: review.user.type,
          };
          reviewersById.set(userId, reviewer);
        }

        // `review` records that they reviewed at all, its date only their last
        // decision: commenting again afterwards does not undo it. Github
        // backfills `submitted_at` on every submitted review; a pending one it
        // would omit is not one of these.
        reviewer.review ??= { endedAt: undefined };
        const state = review.state.toUpperCase();
        if (review.submitted_at) {
          reviewer.review.submittedAt = new Date(review.submitted_at);
        }
        if (state !== "COMMENTED") {
          reviewer.state = state as ReviewState;
          reviewer.authorAssociation = review.author_association;
          reviewer.review.endedAt = new Date(review.submitted_at ?? Date.now());
        }
      });

      return [];
    },
  );

  // override state if review is requested since
  const requestedReviewers = pullRequest.requested_reviewers || [];
  requestedReviewers.filter(ExcludesFalsy).forEach((rr) => {
    const reviewerId = Number(rr.id);
    const reviewer = reviewersById.get(reviewerId);
    if (reviewer) {
      reviewer.state = "REVIEW_REQUESTED";
    } else {
      // never reviewed anything, so `review` stays absent rather than empty
      reviewersById.set(reviewerId, {
        id: reviewerId,
        login: (rr as any).login,
        type: (rr as any).type,
        state: "REVIEW_REQUESTED",
      });
    }
  });

  return {
    reviewersWithState: [...reviewersById.values()],
    requestedReviewers: requestedReviewers.filter(ExcludesFalsy).map((rr) => ({
      id: Number(rr.id),
      login: (rr as any).login,
      type: (rr as any).type,
    })),
    requestedTeam: (pullRequest.requested_teams || []).map((team) => ({
      id: team.id,
      name: team.name,
    })),
  };
};
