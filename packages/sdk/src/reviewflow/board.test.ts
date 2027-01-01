/* oxlint-disable typescript/require-await */
import { describe, expect, it } from "vitest";
import type { ReviewflowBoardSnapshot } from "./board.ts";
import {
  applyStreamEvent,
  assembleBoard,
  findBoardPullRequest,
  firstRequestedReviews,
  isPullRequestOnBoard,
  isReviewRequestOnBoard,
  readAccountBoards,
  toBoardPr,
  withAccountBoard,
  withoutAnsweredReviewRequests,
} from "./board.ts";
import type { ReviewflowGroup, ReviewflowPrDetail } from "./client.ts";

const detail = (
  overrides: Partial<ReviewflowPrDetail> = {},
): ReviewflowPrDetail => ({
  id: "rf-12",
  ownerRepo: "owner/repo",
  number: 12,
  title: "a pull request",
  url: "https://github.com/owner/repo/pull/12",
  headRef: "feat/one",
  baseRef: "main",
  headSha: "abc",
  baseSha: "def",
  state: "open",
  reviewState: "requested",
  author: "me",
  authorPerson: null,
  checks: {
    conclusion: "inProgress",
    passed: 1,
    failed: 0,
    pending: 2,
    running: 1,
    failedNames: [],
    failedChecksAndStatuses: [],
    checkRuns: null,
    statuses: null,
  },
  lintFailed: false,
  approvedBy: [],
  changesRequestedBy: [],
  requestedReviewers: [],
  reRequestedReviewers: [],
  requestedTeams: [],
  assignees: [],
  assigneePeople: [],
  reviewers: [],
  labels: [],
  labelDetails: [],
  statusLinks: [],
  changes: null,
  createdAt: null,
  openedAt: null,
  approvedAt: null,
  unresolvedThreads: 0,
  conversationResolutionRequired: null,
  automergeLabel: null,
  skipCiLabel: null,
  approvalReleasesAutoMerge: null,
  autoMergeCommitMessage: null,
  mergeBy: null,
  viewerState: null,
  mergeable: "mergeable",
  closedAt: null,
  commentActivityAt: null,
  reviewActivityAt: null,
  reviewCommentActivityAt: null,
  bodyEditedAt: null,
  updatedAt: "2026-10-18T09:00:00.000Z",
  ...overrides,
});

describe("toBoardPr", () => {
  it("keeps what the row's actions need", () => {
    const viewerState = {
      reviewProgress: "decided",
      canDeclineReview: false,
      canMerge: true,
      canRequestReviewAgain: false,
    } as const;
    const failedChecksAndStatuses = [
      { name: "build", url: "https://ci.example/build" },
    ];
    const { checks } = detail();
    expect(
      toBoardPr(
        detail({ viewerState, checks: { ...checks, failedChecksAndStatuses } }),
      ),
    ).toMatchObject({ headSha: "abc", viewerState, failedChecksAndStatuses });
  });
});

const group = (
  key: string,
  buckets: { key: string; total: number; prs: ReviewflowPrDetail[] }[],
): ReviewflowGroup => ({
  key,
  title: key,
  buckets: buckets.map((bucket) => ({ ...bucket, title: bucket.key })),
});

const christophehurpeau: ReviewflowGroup[] = [
  group("mine", [
    { key: "review", total: 120, prs: [detail({ id: "a", number: 1 })] },
    { key: "drafts", total: 1, prs: [detail({ id: "b", number: 2 })] },
  ]),
  group("others", [{ key: "watching", total: 3, prs: [] }]),
];
const beta: ReviewflowGroup[] = [
  group("mine", [
    {
      key: "review",
      total: 2,
      prs: [detail({ id: "c", ownerRepo: "beta/x", number: 3 })],
    },
  ]),
];

const snapshot = (): ReviewflowBoardSnapshot =>
  withAccountBoard(
    withAccountBoard({}, "christophehurpeau", {
      groups: christophehurpeau,
      fetchedAt: "2026-11-06T10:00:00Z",
    }),
    "beta",
    { groups: beta, fetchedAt: "2026-11-06T09:00:00Z" },
  );

describe("assembleBoard", () => {
  it("is null before any read", () => {
    expect(assembleBoard({}, "me")).toEqual({ board: null, viewer: "me" });
  });

  it("merges accounts bucket by bucket, adds totals, keeps order and the oldest read", () => {
    const { board, viewer } = assembleBoard(snapshot(), "me");
    expect(viewer).toBe("me");
    expect(board?.fetchedAt).toBe("2026-11-06T09:00:00Z");
    expect(board?.groups.map((g) => g.key)).toEqual(["mine", "others"]);
    const [mine] = board!.groups;
    expect(mine!.buckets.map((b) => [b.key, b.total])).toEqual([
      ["review", 122],
      ["drafts", 1],
    ]);
    expect(mine!.buckets[0]!.prs.map((pr) => pr.id)).toEqual(["a", "c"]);
  });

  it("only covers the accounts asked for", () => {
    const { board } = assembleBoard(snapshot(), null, ["beta"]);
    expect(board?.groups).toHaveLength(1);
    expect(board?.groups[0]?.buckets[0]?.total).toBe(2);
  });

  it("carries the row fields the screen needs", () => {
    const { board } = assembleBoard(snapshot(), null, ["beta"]);
    expect(board?.groups[0]?.buckets[0]?.prs[0]).toMatchObject({
      id: "c",
      checksFailed: 0,
      checksConclusion: "inProgress",
      reviewState: "requested",
    });
  });
});

describe("isPullRequestOnBoard", () => {
  const { board } = assembleBoard(snapshot(), null);

  it("finds a row by repository, ignoring case, and number", () => {
    expect(
      isPullRequestOnBoard(board, { ownerRepo: "Beta/X", number: 3 }),
    ).toBe(true);
  });

  it("finds the row itself, and nothing for another pull request", () => {
    expect(
      findBoardPullRequest(board, { ownerRepo: "Beta/X", number: 3 }),
    ).toMatchObject({ ownerRepo: "beta/x", number: 3 });
    expect(
      findBoardPullRequest(board, { ownerRepo: "beta/x", number: 1 }),
    ).toBeNull();
  });

  it("is false for another number, another repository, or no board", () => {
    expect(
      isPullRequestOnBoard(board, { ownerRepo: "beta/x", number: 1 }),
    ).toBe(false);
    expect(
      isPullRequestOnBoard(board, { ownerRepo: "owner/other", number: 1 }),
    ).toBe(false);
    expect(isPullRequestOnBoard(null, { ownerRepo: "beta/x", number: 3 })).toBe(
      false,
    );
  });
});

describe("answered review requests", () => {
  const reviewed = { ownerRepo: "Owner/Repo", number: 1 };
  const requesting = () =>
    assembleBoard(
      {
        owner: {
          fetchedAt: "2026-10-18T10:00:00.000Z",
          groups: [
            group("requesting-attention", [
              {
                key: "requested-reviews",
                total: 4,
                prs: [
                  detail({ id: "a", number: 1 }),
                  detail({ id: "b", number: 2 }),
                ],
              },
              {
                key: "re-requested-reviews",
                total: 1,
                prs: [detail({ id: "a", number: 1 })],
              },
            ]),
            group("mine", [
              {
                key: "ready-to-merge",
                total: 1,
                prs: [detail({ id: "a", number: 1 })],
              },
            ]),
          ],
        },
      },
      "me",
    );

  it("tells a pull request in a review request bucket, whatever the owner's case", () => {
    const { board } = requesting();
    expect(isReviewRequestOnBoard(board, reviewed)).toBe(true);
    expect(
      isReviewRequestOnBoard(board, { ownerRepo: "owner/repo", number: 3 }),
    ).toBe(false);
    expect(isReviewRequestOnBoard(null, reviewed)).toBe(false);
  });

  it("is not a review request in any other bucket", () => {
    const board = withoutAnsweredReviewRequests(requesting().board, [reviewed]);
    expect(isReviewRequestOnBoard(board, reviewed)).toBe(false);
    expect(isPullRequestOnBoard(board, reviewed)).toBe(true);
  });

  it("drops answered pull requests from the review request buckets only, totals with them", () => {
    const board = withoutAnsweredReviewRequests(requesting().board, [reviewed]);
    expect(
      board?.groups.map((g) =>
        g.buckets.map((bucket) => ({
          key: bucket.key,
          total: bucket.total,
          numbers: bucket.prs.map((pr) => pr.number),
        })),
      ),
    ).toEqual([
      [
        { key: "requested-reviews", total: 3, numbers: [2] },
        { key: "re-requested-reviews", total: 0, numbers: [] },
      ],
      [{ key: "ready-to-merge", total: 1, numbers: [1] }],
    ]);
  });

  it("takes the first requested reviews in the board's order, not the re-requested ones", () => {
    const { board } = requesting();
    expect(firstRequestedReviews(board, 1)).toEqual([
      { ownerRepo: "owner/repo", number: 1 },
    ]);
    expect(firstRequestedReviews(board, 5)).toEqual([
      { ownerRepo: "owner/repo", number: 1 },
      { ownerRepo: "owner/repo", number: 2 },
    ]);
    expect(firstRequestedReviews(null, 2)).toEqual([]);
  });

  it("answers the board as is when nothing was answered", () => {
    const { board } = requesting();
    expect(withoutAnsweredReviewRequests(board, [])).toBe(board);
    expect(withoutAnsweredReviewRequests(null, [reviewed])).toBeNull();
  });

  it("keeps the fields a host adds to its board, its rows and its buckets", () => {
    const hostBoard = {
      fetchedAt: "2026-10-18T10:00:00.000Z",
      groups: [
        {
          key: "requesting-attention",
          buckets: [
            {
              key: "requested-reviews",
              total: 2,
              prs: [
                { ownerRepo: "owner/repo", number: 1, taskId: "t1" },
                { ownerRepo: "owner/repo", number: 2, taskId: null },
              ],
            },
          ],
        },
      ],
    };
    const filtered = withoutAnsweredReviewRequests(hostBoard, [reviewed]);
    expect(filtered?.fetchedAt).toBe(hostBoard.fetchedAt);
    expect(filtered?.groups[0]?.key).toBe("requesting-attention");
    expect(filtered?.groups[0]?.buckets[0]).toEqual({
      key: "requested-reviews",
      total: 1,
      prs: [{ ownerRepo: "owner/repo", number: 2, taskId: null }],
    });
  });
});

describe("readAccountBoards", () => {
  it("lets an account fail alone", async () => {
    const read = await readAccountBoards(
      {
        board: async (account) => {
          if (account === "beta") throw new Error("forbidden");
          return christophehurpeau;
        },
      },
      ["christophehurpeau", "beta"],
    );
    expect(read.boards.map((b) => b.account)).toEqual(["christophehurpeau"]);
    expect(read.errors).toEqual([{ account: "beta", message: "forbidden" }]);
  });
});

describe("applyStreamEvent", () => {
  it("replaces a row in place and flags the account for a read", () => {
    const before = snapshot();
    const pr = detail({ id: "a", number: 1, title: "renamed" });
    const applied = applyStreamEvent(before, { type: "pr", pr });
    expect(applied.changed).toBe(true);
    expect(applied.readAccounts).toEqual(["christophehurpeau"]);
    expect(
      assembleBoard(applied.snapshot, null, ["christophehurpeau"]).board
        ?.groups[0]?.buckets[0]?.prs[0]?.title,
    ).toBe("renamed");
    // the input is not mutated
    expect(before.christophehurpeau!.groups[0]!.buckets[0]!.prs[0]!.title).toBe(
      "a pull request",
    );
  });

  it("flags the owner's account for a pull request not on the board yet, changing nothing", () => {
    const before = snapshot();
    const applied = applyStreamEvent(before, {
      type: "pr",
      pr: detail({ id: "new", ownerRepo: "ChristopheHurpeau/repo", number: 9 }),
    });
    expect(applied.changed).toBe(false);
    expect(applied.snapshot).toBe(before);
    expect(applied.readAccounts).toEqual(["christophehurpeau"]);
  });

  it("removes a row and lowers the total", () => {
    const applied = applyStreamEvent(snapshot(), {
      type: "prRemoved",
      id: "a",
    });
    const bucket = applied.snapshot.christophehurpeau!.groups[0]!.buckets[0]!;
    expect(bucket.prs).toEqual([]);
    expect(bucket.total).toBe(119);
    expect(applied.readAccounts).toEqual(["christophehurpeau"]);
  });

  it("ignores events that are not about a pull request", () => {
    const before = snapshot();
    expect(applyStreamEvent(before, { type: "ready" })).toEqual({
      snapshot: before,
      changed: false,
      readAccounts: [],
    });
  });
});
