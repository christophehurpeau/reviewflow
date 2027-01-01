import type { PullRequestRef, PullRequestSummary } from "../api/pullRequest.ts";
import type { PrState } from "../types/entities.ts";
import type {
  ReviewflowChecksConclusion,
  ReviewflowFailedCheck,
  ReviewflowMergeable,
  ReviewflowPrChanges,
  ReviewflowReviewState,
  ReviewflowStatusLink,
  ReviewflowViewerState,
} from "../types/reviewflow.ts";
import type {
  ReviewflowClient,
  ReviewflowGroup,
  ReviewflowPrDetail,
} from "./client.ts";
import type { ReviewflowStreamEvent } from "./stream.ts";

/**
 * The pull requests board, assembled from what the reviewflow client answers.
 * Pure functions over plain data: a caller keeps the snapshot wherever it
 * likes (memory, a database) and turns it into the answer with `assembleBoard`.
 */

/**
 * One pull request of the board, as reviewflow computed it. `null` is
 * reviewflow not knowing, shown as unknown, never guessed.
 */
export interface ReviewflowBoardPr {
  /** reviewflow's id */
  id: string;
  ownerRepo: string;
  number: number;
  title: string;
  url: string;
  headRef: string | null;
  baseRef: string | null;
  /** absent from a row a host built or stored without it, as the two below */
  headSha?: string | null;
  state: PrState | null;
  reviewState: ReviewflowReviewState | null;
  author: string | null;
  authorAvatarUrl: string | null;
  checksFailed: number;
  checksConclusion: ReviewflowChecksConclusion;
  checksRunning: number;
  /** after reviewflow's allowed-to-fail rules, so possibly fewer than `checksFailed` */
  failedChecks: string[];
  failedChecksAndStatuses?: ReviewflowFailedCheck[];
  lintFailed: boolean;
  approvedBy: string[];
  changesRequestedBy: string[];
  /** asked for the first time */
  requestedReviewers: string[];
  /** asked again after having reviewed */
  reRequestedReviewers: string[];
  requestedTeams: string[];
  assignees: string[];
  statusLinks: ReviewflowStatusLink[];
  changes: ReviewflowPrChanges | null;
  openedAt: string | null;
  approvedAt: string | null;
  /** can outlive a reopening: only meaningful with a closed or merged `state` */
  closedAt: string | null;
  labels: string[];
  unresolvedThreads: number | null;
  mergeable: ReviewflowMergeable;
  /** null from a reviewflow that predates it */
  viewerState?: ReviewflowViewerState | null;
  /** reviewflow's last write */
  updatedAt: string;
}

/**
 * Keys and titles are reviewflow's, kept as strings: a bucket it adds later is
 * rendered without a release.
 */
export interface ReviewflowBoardBucket {
  key: string;
  title: string;
  /** the bucket's size in reviewflow, accounts added up; `prs` stops at the pages read */
  total: number;
  /** in the bucket's own order */
  prs: ReviewflowBoardPr[];
}

export interface ReviewflowBoardGroup {
  key: string;
  title: string;
  buckets: ReviewflowBoardBucket[];
}

/**
 * `GET /api/reviewflow/board`, and the data of a `board` event: the boards of
 * every account read, bucket by bucket with their totals added up; `board` is
 * null before any account was read.
 */
export interface ReviewflowBoardResponse {
  board: { fetchedAt: string; groups: ReviewflowBoardGroup[] } | null;
  /** the token's GitHub login, named "you" on the board */
  viewer: string | null;
}

/** `GET /api/reviewflow/closed`: empty without a token */
export interface ReviewflowClosedPullRequestsResponse {
  /** every match in reviewflow; `prs` stops at the first page */
  total: number;
  prs: ReviewflowBoardPr[];
  viewer: string | null;
}

export const toBoardPr = (pr: ReviewflowPrDetail): ReviewflowBoardPr => ({
  id: pr.id,
  ownerRepo: pr.ownerRepo,
  number: pr.number,
  title: pr.title,
  url: pr.url,
  headRef: pr.headRef,
  baseRef: pr.baseRef,
  headSha: pr.headSha,
  state: pr.state,
  reviewState: pr.reviewState,
  author: pr.author,
  authorAvatarUrl: pr.authorPerson?.avatarUrl ?? null,
  checksFailed: pr.checks.failed,
  checksConclusion: pr.checks.conclusion,
  checksRunning: pr.checks.running,
  failedChecks: pr.checks.failedNames,
  failedChecksAndStatuses: pr.checks.failedChecksAndStatuses,
  lintFailed: pr.lintFailed,
  approvedBy: pr.approvedBy,
  changesRequestedBy: pr.changesRequestedBy,
  requestedReviewers: pr.requestedReviewers,
  reRequestedReviewers: pr.reRequestedReviewers,
  requestedTeams: pr.requestedTeams,
  assignees: pr.assignees,
  statusLinks: pr.statusLinks,
  changes: pr.changes,
  openedAt: pr.openedAt,
  approvedAt: pr.approvedAt,
  closedAt: pr.closedAt,
  labels: pr.labels,
  unresolvedThreads: pr.unresolvedThreads,
  mergeable: pr.mergeable,
  viewerState: pr.viewerState,
  updatedAt: pr.updatedAt,
});

export interface AccountBoard {
  groups: ReviewflowGroup[];
  /** ISO date of the read */
  fetchedAt: string;
}

/** each account's last read, keyed by the account as the caller spells it */
export type ReviewflowBoardSnapshot = Record<string, AccountBoard>;

/** the account (owner) a pull request belongs to, lowercased */
export const accountOfOwnerRepo = (ownerRepo: string): string =>
  ownerRepo.slice(0, ownerRepo.indexOf("/")).toLowerCase();

const isPullRequest = (
  pr: Pick<ReviewflowBoardPr, "number" | "ownerRepo">,
  { ownerRepo, number }: PullRequestRef,
): boolean =>
  pr.number === number &&
  pr.ownerRepo.toLowerCase() === ownerRepo.toLowerCase();

/** the pull request's row, from whichever bucket holds it first */
export const findBoardPullRequest = (
  board: ReviewflowBoardResponse["board"],
  ref: PullRequestRef,
): ReviewflowBoardPr | null => {
  for (const group of board?.groups ?? []) {
    for (const bucket of group.buckets) {
      const found = bucket.prs.find((pr) => isPullRequest(pr, ref));
      if (found !== undefined) return found;
    }
  }
  return null;
};

/** a board row heads the screen as reviewflow's copy would, without the shas */
export const summaryOfBoardPr = (
  pr: ReviewflowBoardPr,
): PullRequestSummary => ({
  ownerRepo: pr.ownerRepo,
  number: pr.number,
  title: pr.title,
  url: pr.url,
  state: pr.state,
  reviewState: pr.reviewState,
  author: pr.author,
  headRef: pr.headRef,
  baseRef: pr.baseRef,
  headSha: null,
  baseSha: null,
  checksConclusion: pr.checksConclusion,
});

export const isPullRequestOnBoard = (
  board: ReviewflowBoardResponse["board"],
  ref: PullRequestRef,
): boolean => findBoardPullRequest(board, ref) !== null;

const requestedReviewsBucket = "requested-reviews";
/**
 * reviewflow's buckets of a review asked of the viewer, for the first time or
 * again: for a host that keeps the board where these helpers cannot read it
 * (a database).
 */
export const reviewRequestBucketKeys: readonly string[] = [
  requestedReviewsBucket,
  "re-requested-reviews",
];
const reviewRequestBuckets = new Set(reviewRequestBucketKeys);

/** the first reviews asked of the viewer for the first time, in the board's order */
export const firstRequestedReviews = (
  board: ReviewflowBoardResponse["board"],
  count: number,
): PullRequestRef[] =>
  (
    board?.groups
      .flatMap(({ buckets }) => buckets)
      .find(({ key }) => key === requestedReviewsBucket)
      ?.prs.slice(0, count) ?? []
  ).map(({ ownerRepo, number }) => ({ ownerRepo, number }));

export const isReviewRequestOnBoard = (
  board: ReviewflowBoardResponse["board"],
  ref: PullRequestRef,
): boolean =>
  board?.groups.some((group) =>
    group.buckets.some(
      (bucket) =>
        reviewRequestBuckets.has(bucket.key) &&
        bucket.prs.some((pr) => isPullRequest(pr, ref)),
    ),
  ) ?? false;

/** what `withoutAnsweredReviewRequests` reads: a host's board may carry more */
export interface ReviewflowBoardShape {
  groups: {
    buckets: {
      key: string;
      total: number;
      prs: Pick<ReviewflowBoardPr, "number" | "ownerRepo">[];
    }[];
  }[];
}

/**
 * The board without the review requests the viewer answered after it was
 * read (`createAnsweredReviewHolds`), totals lowered with them; every other
 * bucket, and every field a host adds, is kept as is.
 */
export const withoutAnsweredReviewRequests = <
  Board extends ReviewflowBoardShape,
>(
  board: Board | null,
  answered: PullRequestRef[],
): Board | null => {
  if (board === null || answered.length === 0) return board;
  const isAnswered = (
    pr: Pick<ReviewflowBoardPr, "number" | "ownerRepo">,
  ): boolean => answered.some((ref) => isPullRequest(pr, ref));
  return {
    ...board,
    groups: board.groups.map((group) => ({
      ...group,
      buckets: group.buckets.map((bucket) => {
        if (!reviewRequestBuckets.has(bucket.key)) return bucket;
        const prs = bucket.prs.filter((pr) => !isAnswered(pr));
        const removed = bucket.prs.length - prs.length;
        if (removed === 0) return bucket;
        return { ...bucket, total: Math.max(0, bucket.total - removed), prs };
      }),
    })),
  };
};

/** Replaces one account's read; the other accounts' are left as they are. */
export const withAccountBoard = (
  snapshot: ReviewflowBoardSnapshot,
  account: string,
  board: AccountBoard,
): ReviewflowBoardSnapshot => ({ ...snapshot, [account]: board });

export interface AccountBoardRead {
  boards: { account: string; groups: ReviewflowGroup[] }[];
  /** an account that failed alone: the others still count */
  errors: { account: string; message: string }[];
}

/**
 * Reads each account's board (the client follows the extra pages past the
 * first 100 of a bucket). One account the token cannot read fails alone.
 */
export const readAccountBoards = async (
  client: Pick<ReviewflowClient, "board">,
  accounts: string[],
): Promise<AccountBoardRead> => {
  const settled = await Promise.allSettled(
    accounts.map(async (account) => ({
      account,
      groups: await client.board(account),
    })),
  );
  const read: AccountBoardRead = { boards: [], errors: [] };
  settled.forEach((result, index) => {
    if (result.status === "fulfilled") read.boards.push(result.value);
    else {
      const { reason } = result;
      read.errors.push({
        account: accounts[index]!,
        message: reason instanceof Error ? reason.message : String(reason),
      });
    }
  });
  return read;
};

interface Flat {
  key: string;
  group: { key: string; title: string };
  title: string;
  total: number;
  position: number;
  prs: ReviewflowBoardPr[];
  fetchedAt: string;
}

/**
 * One bucket per key across the accounts, totals added up: the board is its
 * accounts' boards side by side. `fetchedAt` is the oldest read, the one the
 * age shown has to answer for. Null when no account was read.
 */
export const assembleBoard = (
  snapshot: ReviewflowBoardSnapshot,
  viewer: string | null,
  accounts: string[] = Object.keys(snapshot),
): ReviewflowBoardResponse => {
  const merged = new Map<string, Flat>();
  const fetchedAts: string[] = [];
  for (const account of accounts) {
    const read = snapshot[account];
    if (read === undefined) continue;
    fetchedAts.push(read.fetchedAt);
    let position = 0;
    for (const group of read.groups) {
      for (const bucket of group.buckets) {
        const existing = merged.get(bucket.key);
        const prs = bucket.prs.map((pr) => toBoardPr(pr));
        if (existing === undefined) {
          merged.set(bucket.key, {
            key: bucket.key,
            group: { key: group.key, title: group.title },
            title: bucket.title,
            total: bucket.total,
            position,
            prs,
            fetchedAt: read.fetchedAt,
          });
        } else {
          existing.total += bucket.total;
          existing.position = Math.min(existing.position, position);
          const seen = new Set(existing.prs.map((pr) => pr.id));
          existing.prs.push(...prs.filter((pr) => !seen.has(pr.id)));
        }
        position++;
      }
    }
  }
  if (merged.size === 0) return { board: null, viewer };

  const groups: ReviewflowBoardGroup[] = [];
  for (const bucket of [...merged.values()].toSorted(
    (a, b) => a.position - b.position,
  )) {
    const entry: ReviewflowBoardBucket = {
      key: bucket.key,
      title: bucket.title,
      total: bucket.total,
      prs: bucket.prs,
    };
    const last = groups.at(-1);
    if (last?.key === bucket.group.key) last.buckets.push(entry);
    else {
      groups.push({
        key: bucket.group.key,
        title: bucket.group.title,
        buckets: [entry],
      });
    }
  }
  const [oldest] = fetchedAts.toSorted((a, b) => a.localeCompare(b));
  return { board: { fetchedAt: oldest ?? "", groups }, viewer };
};

export interface AppliedStreamEvent {
  snapshot: ReviewflowBoardSnapshot;
  /** a row of the snapshot was replaced or removed */
  changed: boolean;
  /**
   * The accounts to read again. The board is not rebuilt from events: its
   * buckets are sorted on fields the stream does not carry, so a pull request
   * that may have changed bucket, entered the scope or left it is the signal to
   * read the account again.
   */
  readAccounts: string[];
}

/**
 * Applies a `pr` or `prRemoved` stream event to the snapshot: a row already on
 * the board is replaced in place (or dropped, its bucket's total one lower),
 * and the account is flagged for a fresh read. Any other event changes nothing.
 */
export const applyStreamEvent = (
  snapshot: ReviewflowBoardSnapshot,
  event: ReviewflowStreamEvent,
): AppliedStreamEvent => {
  if (event.type !== "pr" && event.type !== "prRemoved") {
    return { snapshot, changed: false, readAccounts: [] };
  }
  const id = event.type === "pr" ? event.pr.id : event.id;
  let changed = false;
  const holding = new Set<string>();
  const next: ReviewflowBoardSnapshot = {};
  for (const [account, read] of Object.entries(snapshot)) {
    // oxlint-disable-next-line eslint/no-loop-func
    const groups = read.groups.map((group) => ({
      ...group,
      buckets: group.buckets.map((bucket) => {
        if (!bucket.prs.some((pr) => pr.id === id)) return bucket;
        holding.add(account);
        changed = true;
        if (event.type === "pr") {
          return {
            ...bucket,
            prs: bucket.prs.map((pr) => (pr.id === id ? event.pr : pr)),
          };
        }
        return {
          ...bucket,
          total: Math.max(0, bucket.total - 1),
          prs: bucket.prs.filter((pr) => pr.id !== id),
        };
      }),
    }));
    next[account] = { ...read, groups };
  }
  const readAccounts = new Set(holding);
  if (event.type === "pr") {
    const owner = accountOfOwnerRepo(event.pr.ownerRepo);
    for (const account of Object.keys(snapshot)) {
      if (account.toLowerCase() === owner) readAccounts.add(account);
    }
  }
  return {
    snapshot: changed ? next : snapshot,
    changed,
    readAccounts: [...readAccounts],
  };
};
