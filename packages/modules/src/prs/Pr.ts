export type PrBucket =
  | "changes-requested"
  | "drafts"
  | "opened-missing-review-request"
  | "re-requested-reviews"
  | "ready-to-merge"
  | "requested-reviews"
  | "waiting-for-review";

/** what `queryMyPrs` lists: a bucket of the board, or the closed pull requests */
export type MyPrsList = PrBucket | "closed";

export type PrCheckConclusion = "failed" | "in-progress" | "passed" | "unknown";

export type PrReviewState =
  | "approved"
  | "changesRequested"
  | "none"
  | "requested";

export interface PrLabel {
  id: number;
  name: string;
  /** GitHub's hex without `#`; `null` until reviewflow stored it */
  color: string | null;
  description: string | null;
}

export interface PrUserSummary {
  id: number;
  login: string;
  avatarUrl?: string;
}

export interface PrFailedCheck {
  name: string;
  /** set by whoever reported the check or status: untrusted, of any scheme */
  url: string | null;
}

export interface PrChecksSummary {
  conclusion: PrCheckConclusion;
  runningCount: number;
  /** the names of the failed checks, to tell which job broke without opening github */
  failedNames: string[];
  /** `failedNames` with their urls, in the same order; absent from an older server */
  failedChecksAndStatuses?: PrFailedCheck[];
}

export interface PrChangesSummary {
  changedFiles: number;
  additions: number;
  deletions: number;
  /** `null` until reviewflow stored it */
  commits: number | null;
}

/**
 * A reviewflow status that carries a url, surfaced as a link next to the pull
 * request. A notion ticket and a jira issue are the two account configs produce
 * today, but nothing here knows about either.
 */
export interface PrStatusLink {
  /** the reviewflow status name, which is the account config rule's `status` key */
  name: string;
  label: string;
  url: string;
  type: "failure" | "pending" | "success";
}

/** `started`: they reviewed or only said they do, without approving nor requesting changes */
export type ReviewProgress = "decided" | "none" | "started";

/** A review asked from the viewer: both absent where nobody reads it, or from an older server. */
export interface ViewerReviewRequest {
  /** how far they went before being asked, or asked again */
  viewerReviewProgress?: ReviewProgress;
  /** asked by name and not through one of their teams too; the server decides when declining */
  viewerCanDecline?: boolean;
}

export interface PrSummary extends ViewerReviewRequest {
  _id: string;
  orgLogin: string;
  repoName: string;
  number: number;
  title: string;
  url: string;
  headRef: string | null;
  /** `null` until reviewflow has seen a push or an edition of it */
  headSha: string | null;
  isDraft: boolean;
  checks: PrChecksSummary;
  /** reviewflow's own pull request lint (title, commits), failing independently of the checks */
  lintFailed: boolean;
  statusLinks: PrStatusLink[];
  labels: PrLabel[];
  /** `null` when reviewflow cannot know it */
  reviewState: PrReviewState | null;
  approvedBy: PrUserSummary[];
  changesRequestedBy: PrUserSummary[];
  /** asked for a review they have not given on this pull request before */
  requestedReviewers: PrUserSummary[];
  /** asked again, having already reviewed this pull request */
  reRequestedReviewers: PrUserSummary[];
  requestedTeams: string[];
  assignees: PrUserSummary[];
  creator?: PrUserSummary;
  changes?: PrChangesSummary;
  /** `null` until reviewflow has read the review threads once */
  unresolvedThreads: number | null;
  openedAt?: Date;
  approvedAt?: Date;
  /** set on a closed pull request only: a reopened one keeps its old date in mongo */
  closedAt?: Date;
  /** absent on a pull request closed before reviewflow recorded merges */
  isMerged?: boolean;
  /**
   * An open, non-draft pull request whose squash commit message reviewflow
   * wrote, with no automerge requested nor GitHub auto-merge set: one can be
   * enabled in a user's name. GitHub decides whether that user may.
   */
  canEnableAutoMerge: boolean;
  /**
   * Whether that auto-merge can have `[skip ci]` in its commit message: `on`
   * when the skip-ci label already asks for it, `null` when the account has no
   * such label.
   */
  autoMergeSkipCi: "available" | "on" | null;
  /**
   * Approved with nothing else awaited and no automerge requested: merging is
   * all that is left. GitHub, read before merging, has the last word.
   */
  isReadyToMerge: boolean;
  /**
   * The people whose request for changes stands while commits were pushed since.
   * GitHub, read before asking them again, has the last word.
   */
  reviewersToAskAgain: PrUserSummary[];
}
