import type { PullRequestRef } from "../api/pullRequest.ts";

/**
 * A review the viewer submits from a host takes its pull request off their
 * review requests at once: reviewflow learns of it from its webhook seconds
 * later, and a board read in between still lists it there. The hold ends when
 * a read of reviewflow no longer lists it, or after `answeredReviewHoldMs`
 * when reviewflow never drops it (a lost webhook), so a request is never
 * hidden for good.
 *
 * Held in memory: a restart only shows reviewflow's own board again. The board
 * itself stays the host's (memory, a database), read through
 * `isReviewRequested` and filtered with `withoutAnsweredReviewRequests`.
 */
export const answeredReviewHoldMs = 2 * 60_000;

export interface AnsweredReviewHolds {
  /**
   * A review GitHub recorded, with the login GitHub attributed it to. True
   * when it is now held off the board, which the host then sends again.
   */
  reviewSubmitted: (review: PullRequestRef & { reviewer: string }) => boolean;
  /** after a read of reviewflow: the pull requests it no longer requests are released */
  forgetCaughtUp: () => void;
  /** the pull requests held off the review requests now, the expired ones released */
  held: () => PullRequestRef[];
  /** the token changed: its board is another viewer's */
  clear: () => void;
}

export interface CreateAnsweredReviewHoldsParams {
  /** the login the board is read as, null without a token */
  viewer: () => string | null;
  /** whether the last board read lists the pull request in a review request bucket */
  isReviewRequested: (ref: PullRequestRef) => boolean;
  /** epoch ms; injected by tests */
  now?: () => number;
}

interface Hold {
  ref: PullRequestRef;
  /** epoch ms */
  until: number;
}

const isSamePullRequest = (a: PullRequestRef, b: PullRequestRef): boolean =>
  a.number === b.number &&
  a.ownerRepo.toLowerCase() === b.ownerRepo.toLowerCase();

export const createAnsweredReviewHolds = ({
  viewer,
  isReviewRequested,
  now = Date.now,
}: CreateAnsweredReviewHoldsParams): AnsweredReviewHolds => {
  let holds: Hold[] = [];

  const releaseExpired = (): void => {
    const time = now();
    holds = holds.filter(({ until }) => until > time);
  };

  return {
    reviewSubmitted: ({ reviewer, ownerRepo, number }) => {
      const ref = { ownerRepo, number };
      if (viewer()?.toLowerCase() !== reviewer.toLowerCase()) return false;
      if (!isReviewRequested(ref)) return false;
      holds = [
        ...holds.filter((hold) => !isSamePullRequest(hold.ref, ref)),
        { ref, until: now() + answeredReviewHoldMs },
      ];
      return true;
    },
    forgetCaughtUp: () => {
      holds = holds.filter(({ ref }) => isReviewRequested(ref));
    },
    held: () => {
      releaseExpired();
      return holds.map(({ ref }) => ref);
    },
    clear: () => {
      holds = [];
    },
  };
};
