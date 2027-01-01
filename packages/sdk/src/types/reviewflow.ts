export type ReviewflowReviewState =
  | "approved"
  | "changesRequested"
  | "none"
  | "requested";

export type ReviewflowMergeable = "conflicting" | "mergeable" | "unknown";

/**
 * Who merges a pull request whose automerge the user requested: reviewflow in
 * its own name, or only the user.
 */
export type ReviewflowMergeBy = "reviewflow" | "self";

/** `unknown` is a pull request with no check at all */
export type ReviewflowChecksConclusion =
  | "failed"
  | "inProgress"
  | "passed"
  | "unknown";

export interface ReviewflowFailedCheck {
  name: string;
  /**
   * set by whoever reported the check or status: untrusted, of any scheme;
   * null without one, and from a reviewflow that predates it
   */
  url: string | null;
}

/** `started`: they reviewed or only said they do, without approving nor requesting changes */
export type ReviewflowReviewProgress = "decided" | "none" | "started";

/** what the token's user may do from a list; GitHub has the last word */
export interface ReviewflowViewerState {
  /** how far they went before being asked, or asked again */
  reviewProgress: ReviewflowReviewProgress;
  canDeclineReview: boolean;
  canMerge: boolean;
  canRequestReviewAgain: boolean;
}

/** a link reviewflow resolved on the pull request, a ticket key among them */
export interface ReviewflowStatusLink {
  name: string;
  label: string;
  url: string;
}

export interface ReviewflowPrChanges {
  changedFiles: number;
  additions: number;
  deletions: number;
  /** null from a reviewflow that predates it, or for a pull request it stored before */
  commits: number | null;
}

export interface ReviewflowPerson {
  login: string;
  /** GitHub's, null until reviewflow received it */
  avatarUrl: string | null;
}

export type ReviewflowReviewerState =
  | "approved"
  | "changesRequested"
  | "commented"
  | "dismissed"
  | "reRequested"
  | "requested";

export interface ReviewflowReviewer extends ReviewflowPerson {
  state: ReviewflowReviewerState;
  /** their last review of any kind */
  submittedAt: string | null;
}

export interface ReviewflowLabel {
  name: string;
  /** GitHub's hex without `#`, null until reviewflow stored it */
  color: string | null;
  description: string | null;
}

export interface ReviewflowAccount {
  login: string;
  type: "Organization" | "User";
}
