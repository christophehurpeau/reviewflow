import type {
  ReviewflowBoardGroup,
  ReviewflowBoardPr,
  ReviewflowBoardResponse,
  ReviewflowClosedPullRequestsResponse,
  ReviewflowConnectionStatus,
  ReviewflowViewerState,
} from "@reviewflow/sdk";
import { headSha } from "../stories/fixtures.ts";
import { portrait } from "../stories/portrait.ts";
import type { PullRequestBoardExtraSection } from "./pull-request-board.tsx";

export const fetchedAt = "2026-11-06T09:30:00.000Z";

const viewerState = (
  overrides: Partial<ReviewflowViewerState> = {},
): ReviewflowViewerState => ({
  reviewProgress: "none",
  canDeclineReview: false,
  canMerge: false,
  canRequestReviewAgain: false,
  ...overrides,
});

const pr = (
  number: number,
  title: string,
  overrides: Partial<ReviewflowBoardPr> = {},
): ReviewflowBoardPr => ({
  id: `pr-${String(number)}`,
  ownerRepo: "christophehurpeau/storefront",
  number,
  title,
  url: `https://github.com/christophehurpeau/storefront/pull/${String(number)}`,
  headRef: `feat/${String(number)}`,
  baseRef: "main",
  headSha,
  state: "open",
  reviewState: "requested",
  author: "ada",
  authorAvatarUrl: portrait("#7a3e9d"),
  checksFailed: 0,
  checksConclusion: "passed",
  checksRunning: 0,
  failedChecks: [],
  lintFailed: false,
  approvedBy: [],
  changesRequestedBy: [],
  requestedReviewers: ["grace"],
  reRequestedReviewers: [],
  requestedTeams: [],
  assignees: [],
  statusLinks: [],
  changes: { changedFiles: 4, additions: 120, deletions: 18, commits: 3 },
  openedAt: "2026-11-04T10:00:00.000Z",
  approvedAt: null,
  closedAt: null,
  labels: [],
  unresolvedThreads: null,
  mergeable: "mergeable",
  viewerState: viewerState(),
  updatedAt: fetchedAt,
  ...overrides,
});

/** keys, order and titles as reviewflow sends them, see `prBucketDisplay` in @reviewflow/modules */
const groups: ReviewflowBoardGroup[] = [
  {
    key: "requesting-attention",
    title: "PRs requesting your attention",
    buckets: [
      {
        key: "requested-reviews",
        title: "Requested reviews",
        total: 2,
        prs: [
          pr(482, "Cache the cart totals per session", {
            viewerState: viewerState({ canDeclineReview: true }),
          }),
          pr(490, "Drop the legacy checkout route", {
            author: "linus",
            authorAvatarUrl: portrait("#1f7a4d"),
            labels: [":broom: cleanup"],
            statusLinks: [
              {
                name: "ticket",
                label: "SHOP-212",
                url: "https://tracker.example.com/SHOP-212",
              },
            ],
          }),
        ],
      },
      {
        key: "ready-to-merge",
        title: "Ready to merge",
        total: 4,
        prs: [
          pr(455, "Fix the rounding of discounts", {
            author: "grace",
            authorAvatarUrl: null,
            reviewState: "approved",
            approvedBy: ["ada"],
            approvedAt: "2026-11-05T15:00:00.000Z",
            requestedReviewers: [],
            viewerState: viewerState({ canMerge: true }),
          }),
        ],
      },
      {
        key: "changes-requested",
        title: "Changes requested",
        total: 1,
        prs: [
          pr(471, "Paginate the order history", {
            author: "grace",
            authorAvatarUrl: null,
            reviewState: "changesRequested",
            changesRequestedBy: ["ada"],
            unresolvedThreads: 3,
            checksConclusion: "failed",
            failedChecks: ["unit tests", "license"],
            failedChecksAndStatuses: [
              {
                name: "unit tests",
                url: "https://github.com/christophehurpeau/storefront/actions/runs/1",
              },
              { name: "license", url: null },
            ],
            viewerState: viewerState({ canRequestReviewAgain: true }),
          }),
        ],
      },
    ],
  },
  {
    key: "in-progress",
    title: "Your PRs in progress",
    buckets: [
      {
        key: "drafts",
        title: "Drafts",
        total: 1,
        prs: [
          pr(500, "Experiment: edge-cached product pages", {
            author: "grace",
            authorAvatarUrl: null,
            state: "draft",
            checksConclusion: "unknown",
            requestedReviewers: [],
            changes: null,
          }),
        ],
      },
      {
        key: "waiting-for-review",
        title: "Waiting for review",
        total: 1,
        prs: [
          pr(503, "Move the price formatting to the server", {
            author: "grace",
            authorAvatarUrl: null,
            requestedReviewers: ["ada"],
            requestedTeams: ["frontend"],
            checksRunning: 2,
            checksConclusion: "unknown",
          }),
        ],
      },
    ],
  },
];

const reRequestedPr = pr(466, "Split the checkout into steps", {
  requestedReviewers: [],
  reRequestedReviewers: ["grace"],
  viewerState: viewerState({
    reviewProgress: "decided",
    canDeclineReview: true,
  }),
});

/** A review asked again from the viewer, who requested changes. */
export const reRequestedBoardResponse: ReviewflowBoardResponse = {
  board: {
    fetchedAt,
    groups: [
      {
        key: "requesting-attention",
        title: "PRs requesting your attention",
        buckets: [
          {
            key: "re-requested-reviews",
            title: "Re-Requested reviews",
            total: 1,
            prs: [reRequestedPr],
          },
        ],
      },
    ],
  },
  viewer: "grace",
};

export const boardResponse: ReviewflowBoardResponse = {
  board: { fetchedAt, groups },
  viewer: "grace",
};

/** The same board from a reviewflow that says neither what the viewer may do nor the urls of the checks. */
export const olderBoardResponse: ReviewflowBoardResponse = {
  board: {
    fetchedAt,
    groups: groups.map((group) => ({
      ...group,
      buckets: group.buckets.map((bucket) => ({
        ...bucket,
        prs: bucket.prs.map(
          ({ failedChecksAndStatuses, viewerState: _viewerState, ...row }) => ({
            ...row,
            viewerState: null,
          }),
        ),
      })),
    })),
  },
  viewer: "grace",
};

type BucketPrsUpdate = (prs: ReviewflowBoardPr[]) => ReviewflowBoardPr[];

const withBucketPrs = (
  response: ReviewflowBoardResponse,
  bucketKey: string,
  update: BucketPrsUpdate,
): ReviewflowBoardResponse =>
  response.board === null
    ? response
    : {
        ...response,
        board: {
          ...response.board,
          groups: response.board.groups.map((group) => ({
            ...group,
            buckets: group.buckets.map((bucket) => {
              if (bucket.key !== bucketKey) return bucket;
              const prs = update(bucket.prs);
              return {
                ...bucket,
                prs,
                total: bucket.total + prs.length - bucket.prs.length,
              };
            }),
          })),
        },
      };

const reviewedPr = pr(455, "Fix the rounding of discounts", {
  author: "grace",
  authorAvatarUrl: null,
  reviewState: "changesRequested",
  changesRequestedBy: ["ada"],
  requestedReviewers: [],
});

/** #455 gets changes requested: it leaves "Ready to merge" for the top of "Changes requested". */
export const withPrMovedBucket = (
  response: ReviewflowBoardResponse,
): ReviewflowBoardResponse =>
  withBucketPrs(
    withBucketPrs(response, "ready-to-merge", (prs) =>
      prs.filter(({ id }) => id !== reviewedPr.id),
    ),
    "changes-requested",
    (prs) => [reviewedPr, ...prs],
  );

const requestedPr = pr(521, "Rate limit the search endpoint", {
  author: "linus",
  authorAvatarUrl: portrait("#1f7a4d"),
});

/** A review is requested on #521: it enters "Requested reviews" at the top. */
export const withPrAdded = (
  response: ReviewflowBoardResponse,
): ReviewflowBoardResponse =>
  withBucketPrs(response, "requested-reviews", (prs) => [requestedPr, ...prs]);

/** #482 is merged: it leaves "Requested reviews". */
export const withPrRemoved = (
  response: ReviewflowBoardResponse,
): ReviewflowBoardResponse =>
  withBucketPrs(response, "requested-reviews", (prs) =>
    prs.filter(({ number }) => number !== 482),
  );

export const emptyBoardResponse: ReviewflowBoardResponse = {
  board: { fetchedAt, groups: [] },
  viewer: "grace",
};

export const connectedStatus: ReviewflowConnectionStatus = {
  configured: true,
  url: "https://reviewflow.example.com",
  login: "grace",
  accounts: ["grace", "christophehurpeau"],
  stream: "live",
  error: null,
};

export const notConfiguredStatus: ReviewflowConnectionStatus = {
  configured: false,
  url: null,
  login: null,
  accounts: [],
  stream: "off",
  error: null,
};

/** Rows an app lists under the buckets: pull requests no bucket carries. */
export const extraSections: PullRequestBoardExtraSection[] = [
  {
    key: "task-pull-requests",
    title: "Task pull requests",
    rows: [
      pr(512, "Wire the invoice export to the new queue", {
        author: "grace",
        authorAvatarUrl: null,
        requestedReviewers: [],
        reviewState: null,
      }),
      pr(515, "Backfill the legacy order currencies", {
        author: "grace",
        authorAvatarUrl: null,
        state: "draft",
        requestedReviewers: [],
        checksConclusion: "unknown",
        changes: null,
      }),
    ],
  },
];

export const closedResponse: ReviewflowClosedPullRequestsResponse = {
  total: 245,
  viewer: "grace",
  prs: [
    pr(440, "Stop retrying declined payments", {
      state: "merged",
      closedAt: "2026-11-05T17:20:00.000Z",
    }),
    pr(437, "Try a second payment provider", {
      state: "closed",
      author: "linus",
      authorAvatarUrl: portrait("#1f7a4d"),
      checksConclusion: "failed",
      failedChecks: ["e2e"],
      closedAt: "2026-11-03T11:05:00.000Z",
    }),
  ],
};
