import type {
  PrBucket,
  PrChecksSummary,
  PrSummary,
  ReviewProgress,
} from "./Pr.ts";

/** `null` when reviewflow cannot know it, never a guess */
export type PrState = "closed" | "draft" | "merged" | "open";

/** github computes it after each push: `unknown` until it has, or once the base moved */
export type PrMergeable = "conflicting" | "mergeable" | "unknown";

export type PrReviewerState =
  | "approved"
  | "changesRequested"
  | "commented"
  | "dismissed"
  | "requested"
  | "reRequested";

export interface PrReviewer {
  id: number;
  login: string;
  /** GitHub's, `null` until reviewflow stored it */
  avatarUrl: string | null;
  state: PrReviewerState;
  /** their last review of any kind */
  submittedAt: string | null;
  /** when reviewflow received the pending request */
  requestedAt: string | null;
}

/** values are GitHub's; `null` for a check run stored before reviewflow recorded the field */
export interface PrCheckRun {
  name: string;
  status: string | null;
  conclusion: string | null;
  /** `output.title` */
  title: string | null;
  detailsUrl: string | null;
}

/** values are GitHub's; `null` for a status stored before reviewflow recorded the field */
export interface PrCommitStatus {
  context: string;
  state: string;
  description: string | null;
  targetUrl: string | null;
}

export interface PrDetailChecks extends PrChecksSummary {
  passed: number;
  /** after the account's checks allowed to fail and the `/hold-` rule */
  failed: number;
  /** codecov and `/hold-` checks left out, as reviewflow ignores them */
  pending: number;
  /** every check run of the head commit, by name */
  checkRuns: PrCheckRun[];
  /** every commit status of the head commit, by context */
  statuses: PrCommitStatus[];
}

/** What the webapp's lists offer the reader on it; GitHub has the last word. */
export interface PrViewerState {
  /** how far they went before being asked, or asked again */
  reviewProgress: ReviewProgress;
  /** asked by name and not through one of their teams too */
  canDeclineReview: boolean;
  /** its author or an assignee, a merge being all that is left */
  canMerge: boolean;
  /** its author or an assignee, commits being pushed since someone else requested changes */
  canRequestReviewAgain: boolean;
}

/**
 * One pull request as the read api returns it: dates are ISO 8601 strings in
 * UTC, and a field reviewflow cannot know for an old document is `null`.
 * Everything but `myBuckets` and `viewerState` is the same for every reader.
 */
export interface PrDetail extends Omit<
  PrSummary,
  | "approvedAt"
  | "autoMergeSkipCi"
  | "canEnableAutoMerge"
  | "checks"
  | "closedAt"
  | "isMerged"
  | "isReadyToMerge"
  | "openedAt"
  | "reviewersToAskAgain"
  | "viewerCanDecline"
  | "viewerReviewProgress"
> {
  accountId: number;
  repoId: number;
  /** "owner/name" */
  ownerRepo: string;

  baseRef: string | null;
  headSha: string | null;
  /** base branch tip as of the last update of the pull request, not the merge base */
  baseSha: string | null;
  /** `owner/name` of the head branch, a fork for fork pull requests */
  headRepoFullName: string | null;

  state: PrState | null;
  mergeable: PrMergeable;

  flowDates: {
    createdAt: string | null;
    openedAt: string | null;
    readyAt: string | null;
    reviewStartedAt: string | null;
    firstReviewedAt: string | null;
    approvedAt: string | null;
    closedAt: string | null;
    lastPushedAt: string | null;
    lastReviewSubmittedAt: string | null;
    lastCommentActivityAt: string | null;
    lastReviewCommentActivityAt: string | null;
    lastBodyEditedAt: string | null;
  };

  /** people asked or having reviewed, the author excluded; teams are in `requestedTeams` */
  reviewers: PrReviewer[];

  checks: PrDetailChecks;

  /** where it sits on the caller's board, in board order; empty when on none */
  myBuckets: PrBucket[];

  viewerState: PrViewerState;

  /** last reviewflow write */
  updatedAt: string;
}
