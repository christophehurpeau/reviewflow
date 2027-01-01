import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrBucket } from "@reviewflow/modules";
import { prBucketsInOrder } from "@reviewflow/modules";
import type { ReviewflowPr } from "../mongo.ts";
import type { PrBucketContext } from "../prBucketCriteria.ts";
import { buildPrBucketQuery } from "../prBucketCriteria.ts";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import { createToPrDetail } from "./toPrDetail.ts";

const viewerId = 42;
const viewer: PrBucketContext = {
  userId: viewerId,
  accounts: [{ accountId: 1, teams: [{ id: 9, name: "Web", slug: "web" }] }],
};

const emptyReviews = (): ReviewflowPr["reviews"] => ({
  approved: [],
  changesRequested: [],
  commented: [],
  dismissed: [],
  reviewRequested: [],
  teamReviewRequested: [],
  reviewed: [],
});

const buildPr = (overrides: Partial<ReviewflowPr> = {}): ReviewflowPr => ({
  _id: "pr-id",
  account: { id: 1, login: "reviewflow", type: "Organization" },
  repo: { id: 2, name: "api" },
  pr: { number: 412 },
  commentId: 1,
  title: "feat: add the read api",
  isDraft: false,
  isClosed: false,
  reviews: emptyReviews(),
  assignees: [],
  created: new Date("2026-10-01T09:00:00Z"),
  updated: new Date("2026-10-02T10:00:00Z"),
  ...overrides,
});

const toPrDetail = createToPrDetail(viewer, {});

describe("identity and branches", () => {
  it("names the repository as owner/name", () => {
    expect(toPrDetail(buildPr())).toMatchObject({
      _id: "pr-id",
      accountId: 1,
      repoId: 2,
      ownerRepo: "reviewflow/api",
      number: 412,
      url: "https://github.com/reviewflow/api/pull/412",
    });
  });

  it("answers null for what an old document does not hold", () => {
    expect(toPrDetail(buildPr())).toMatchObject({
      headRef: null,
      baseRef: null,
      headSha: null,
      baseSha: null,
      headRepoFullName: null,
      reviewState: null,
      mergeable: "unknown",
      flowDates: {
        createdAt: null,
        openedAt: null,
        readyAt: null,
        reviewStartedAt: null,
        firstReviewedAt: null,
        approvedAt: null,
        closedAt: null,
        lastPushedAt: null,
        lastReviewSubmittedAt: null,
        lastCommentActivityAt: null,
        lastReviewCommentActivityAt: null,
        lastBodyEditedAt: null,
      },
    });
  });

  it("keeps the branches and dates it holds, as iso strings", () => {
    const detail = toPrDetail(
      buildPr({
        headRef: "feat/read-api",
        baseRef: "main",
        headSha: "abc123",
        headRepoFullName: "reviewflow/api",
        reviewState: "requested",
        flowDates: {
          createdAt: new Date("2026-10-01T09:00:00Z"),
          openedAt: new Date("2026-10-01T09:05:00Z"),
          lastPushedAt: new Date("2026-10-02T08:00:00Z"),
          lastReviewCommentActivityAt: new Date("2026-10-02T09:00:00Z"),
        },
      }),
    );

    expect(detail).toMatchObject({
      headRef: "feat/read-api",
      baseRef: "main",
      headSha: "abc123",
      headRepoFullName: "reviewflow/api",
      reviewState: "requested",
      updatedAt: "2026-10-02T10:00:00.000Z",
    });
    expect(detail.flowDates).toMatchObject({
      createdAt: "2026-10-01T09:00:00.000Z",
      openedAt: "2026-10-01T09:05:00.000Z",
      lastPushedAt: "2026-10-02T08:00:00.000Z",
      lastReviewCommentActivityAt: "2026-10-02T09:00:00.000Z",
      closedAt: null,
    });
  });

  it("does not carry the flat dates of the summary", () => {
    const detail = toPrDetail(
      buildPr({
        flowDates: {
          createdAt: new Date("2026-10-01T09:00:00Z"),
          openedAt: new Date("2026-10-01T09:05:00Z"),
        },
      }),
    );

    expect(detail).not.toHaveProperty("openedAt");
    expect(detail).not.toHaveProperty("approvedAt");
  });
});

describe("labels", () => {
  it("keeps the id, name, color and description of each stored label", () => {
    expect(
      toPrDetail(
        buildPr({
          labels: [
            {
              id: 7,
              name: "merge/automerge",
              color: "238636",
              description: "merged by reviewflow",
            },
          ],
        }),
      ).labels,
    ).toEqual([
      {
        id: 7,
        name: "merge/automerge",
        color: "238636",
        description: "merged by reviewflow",
      },
    ]);
  });

  it("answers null for the color of a label stored before it", () => {
    expect(
      toPrDetail(buildPr({ labels: [{ id: 7, name: "merge/automerge" }] }))
        .labels,
    ).toEqual([
      { id: 7, name: "merge/automerge", color: null, description: null },
    ]);
  });

  it("is empty for a document stored before labels were", () => {
    expect(toPrDetail(buildPr()).labels).toEqual([]);
  });
});

describe("unresolvedThreads", () => {
  const thread = {
    rootCommentId: 1,
    url: "https://github.com/reviewflow/api/pull/412#discussion_r1",
    path: "src/a.ts",
    authorLogin: "reviewer",
    reviewId: 1,
  };

  it("is null until the threads were read", () => {
    expect(toPrDetail(buildPr()).unresolvedThreads).toBeNull();
  });

  it("counts the stored threads", () => {
    expect(
      toPrDetail(buildPr({ unresolvedThreads: [thread, thread] }))
        .unresolvedThreads,
    ).toBe(2);
    expect(
      toPrDetail(buildPr({ unresolvedThreads: [] })).unresolvedThreads,
    ).toBe(0);
  });
});

describe("mergeable", () => {
  it("reads the stored value", () => {
    expect(toPrDetail(buildPr({ mergeable: "conflicting" })).mergeable).toBe(
      "conflicting",
    );
  });
});

describe("state", () => {
  it.each([
    [{ isClosed: false, isDraft: false }, "open"],
    [{ isClosed: false, isDraft: true }, "draft"],
    [{ isClosed: true, isMerged: true }, "merged"],
    [{ isClosed: true, isMerged: false }, "closed"],
    [{ isClosed: true }, null],
  ] as const)("maps %j to %j", (fields, state) => {
    expect(toPrDetail(buildPr(fields)).state).toBe(state);
  });
});

describe("reviewers", () => {
  it("lists each person with their state and dates, the author left out", () => {
    const detail = toPrDetail(
      buildPr({
        creator: { id: 7, login: "author" },
        reviews: {
          ...emptyReviews(),
          reviewRequested: [
            {
              id: 10,
              login: "first",
              requestedAt: new Date("2026-10-02T08:00:00Z"),
            },
            { id: 11, login: "again" },
          ],
          approved: [
            {
              id: 12,
              login: "approver",
              avatar_url: "https://avatars.githubusercontent.com/u/12?v=4",
            },
          ],
          changesRequested: [{ id: 13, login: "blocker" }],
          commented: [
            { id: 14, login: "commenter" },
            { id: 7, login: "author" },
          ],
          dismissed: [{ id: 15, login: "dismissed" }],
          reviewed: [
            {
              id: 11,
              login: "again",
              submittedAt: new Date("2026-10-01T12:00:00Z"),
            },
            {
              id: 12,
              login: "approver",
              submittedAt: new Date("2026-10-02T09:00:00Z"),
            },
            {
              id: 7,
              login: "author",
              submittedAt: new Date("2026-10-02T09:30:00Z"),
            },
          ],
        },
      }),
    );

    expect(detail.reviewers).toEqual([
      {
        id: 10,
        login: "first",
        avatarUrl: null,
        state: "requested",
        submittedAt: null,
        requestedAt: "2026-10-02T08:00:00.000Z",
      },
      {
        id: 11,
        login: "again",
        avatarUrl: null,
        state: "reRequested",
        submittedAt: "2026-10-01T12:00:00.000Z",
        requestedAt: null,
      },
      {
        id: 12,
        login: "approver",
        avatarUrl: "https://avatars.githubusercontent.com/u/12?v=4",
        state: "approved",
        submittedAt: "2026-10-02T09:00:00.000Z",
        requestedAt: null,
      },
      {
        id: 13,
        login: "blocker",
        avatarUrl: null,
        state: "changesRequested",
        submittedAt: null,
        requestedAt: null,
      },
      {
        id: 14,
        login: "commenter",
        avatarUrl: null,
        state: "commented",
        submittedAt: null,
        requestedAt: null,
      },
      {
        id: 15,
        login: "dismissed",
        avatarUrl: null,
        state: "dismissed",
        submittedAt: null,
        requestedAt: null,
      },
    ]);
  });
});

describe("checks", () => {
  it("counts passed, failed and pending with reviewflow's rules", () => {
    const detail = toPrDetail(
      buildPr({
        checksConclusion: {
          a: { name: "build", conclusion: "success" },
          b: { name: "lint", conclusion: "skipped" },
          c: { name: "test", conclusion: "failure" },
          d: { name: "e2e", conclusion: null },
          e: { name: "codecov/patch", conclusion: null },
          f: { name: "ci/hold-deploy", conclusion: "failure" },
        },
        statusesConclusion: {
          g: { context: "ci/legacy", state: "success" },
          h: { context: "ci/deploy", state: "pending" },
        },
      }),
    );

    expect(detail.checks).toMatchObject({
      conclusion: "failed",
      runningCount: 2,
      failedNames: ["test"],
      passed: 3,
      failed: 1,
      pending: 2,
    });
  });

  it("lists each check run and status by name, null where not recorded", () => {
    const detail = toPrDetail(
      buildPr({
        checksConclusion: {
          a: {
            name: "test",
            status: "completed",
            conclusion: "failure",
            title: "2 tests failed",
            details_url:
              "https://github.com/reviewflow/api/actions/runs/1/job/2",
          },
          b: { name: "build", conclusion: "success" },
        },
        statusesConclusion: {
          c: {
            context: "ci/deploy",
            state: "pending",
            description: "Deploying preview",
            target_url: "https://deploy.example/1",
          },
          d: { context: "ci/legacy", state: "success" },
        },
      }),
    );

    expect(detail.checks.checkRuns).toEqual([
      {
        name: "build",
        status: null,
        conclusion: "success",
        title: null,
        detailsUrl: null,
      },
      {
        name: "test",
        status: "completed",
        conclusion: "failure",
        title: "2 tests failed",
        detailsUrl: "https://github.com/reviewflow/api/actions/runs/1/job/2",
      },
    ]);
    expect(detail.checks.statuses).toEqual([
      {
        context: "ci/deploy",
        state: "pending",
        description: "Deploying preview",
        targetUrl: "https://deploy.example/1",
      },
      {
        context: "ci/legacy",
        state: "success",
        description: null,
        targetUrl: null,
      },
    ]);
  });
});

describe("viewerState", () => {
  const me = { id: viewerId, login: "me" };
  const other = { id: 8, login: "other" };

  it("offers nothing on a pull request of someone else", () => {
    expect(
      toPrDetail(
        buildPr({
          creator: other,
          reviews: { ...emptyReviews(), approved: [{ id: 9, login: "third" }] },
        }),
      ).viewerState,
    ).toEqual({
      reviewProgress: "none",
      canDeclineReview: false,
      canMerge: false,
      canRequestReviewAgain: false,
    });
  });

  it.each([
    ["none", []],
    ["started", [me]],
    ["decided", [{ ...me, endedAt: new Date("2026-10-01T12:00:00Z") }]],
  ] as const)("tells a review %s", (reviewProgress, reviewed) => {
    expect(
      toPrDetail(
        buildPr({
          creator: other,
          reviews: {
            ...emptyReviews(),
            reviewRequested: [me],
            reviewed: [...reviewed],
          },
        }),
      ).viewerState,
    ).toMatchObject({ reviewProgress, canDeclineReview: true });
  });

  it("declines no review also asked from a team of the viewer", () => {
    const requestedWith = (teamId: number): boolean =>
      toPrDetail(
        buildPr({
          creator: other,
          reviews: {
            ...emptyReviews(),
            reviewRequested: [me],
            teamReviewRequested: [{ id: teamId, name: "Web" }],
          },
        }),
      ).viewerState.canDeclineReview;

    expect(requestedWith(9)).toBe(false);
    expect(requestedWith(10)).toBe(true);
  });

  it.each([
    ["author", { creator: me }],
    ["assignee", { creator: other, assignees: [me] }],
  ] as const)("lets the %s merge once approved", (_who, { ...owners }) => {
    const mergeable = (reviews: Partial<ReviewflowPr["reviews"]>): boolean =>
      toPrDetail(
        buildPr({
          creator: owners.creator,
          assignees: "assignees" in owners ? [...owners.assignees] : [],
          reviews: { ...emptyReviews(), ...reviews },
        }),
      ).viewerState.canMerge;

    expect(mergeable({ approved: [other] })).toBe(true);
    expect(mergeable({ approved: [other], reviewRequested: [other] })).toBe(
      false,
    );
  });

  it("lets the author ask again once commits were pushed", () => {
    const pushedAt = (at: string): boolean =>
      toPrDetail(
        buildPr({
          creator: me,
          lastPushes: [{ at: new Date(at) }] as ReviewflowPr["lastPushes"],
          reviews: {
            ...emptyReviews(),
            changesRequested: [other],
            reviewed: [{ ...other, endedAt: new Date("2026-10-02T08:00:00Z") }],
          },
        }),
      ).viewerState.canRequestReviewAgain;

    expect(pushedAt("2026-10-02T09:00:00Z")).toBe(true);
    expect(pushedAt("2026-10-02T07:00:00Z")).toBe(false);
  });
});

/**
 * `myBuckets` evaluates the board criteria in memory: this checks the
 * evaluation agrees with mongo running the same criteria, over documents
 * reaching every bucket.
 */
describe("myBuckets agrees with mongo", () => {
  let stores: TestMongoStores;

  const documents: ReviewflowPr[] = [
    buildPr({ _id: "nobody", creator: { id: 7, login: "author" } }),
    buildPr({
      _id: "mine-missing-request",
      creator: { id: viewerId, login: "me" },
    }),
    buildPr({
      _id: "mine-draft",
      isDraft: true,
      creator: { id: viewerId, login: "me" },
    }),
    buildPr({
      _id: "mine-assigned-waiting",
      creator: { id: 7, login: "author" },
      assignees: [{ id: viewerId, login: "me" }],
      reviews: {
        ...emptyReviews(),
        reviewRequested: [{ id: 8, login: "other" }],
      },
    }),
    buildPr({
      _id: "mine-ready",
      creator: { id: viewerId, login: "me" },
      reviews: { ...emptyReviews(), approved: [{ id: 8, login: "other" }] },
    }),
    buildPr({
      _id: "mine-changes",
      creator: { id: viewerId, login: "me" },
      reviews: {
        ...emptyReviews(),
        changesRequested: [{ id: 8, login: "other" }],
      },
    }),
    buildPr({
      _id: "asked-of-me",
      creator: { id: 7, login: "author" },
      reviews: {
        ...emptyReviews(),
        reviewRequested: [{ id: viewerId, login: "me" }],
      },
    }),
    buildPr({
      _id: "asked-of-my-team",
      creator: { id: 7, login: "author" },
      reviews: {
        ...emptyReviews(),
        teamReviewRequested: [{ id: 9, name: "Web" }],
      },
    }),
    buildPr({
      _id: "asked-of-me-again",
      creator: { id: 7, login: "author" },
      reviews: {
        ...emptyReviews(),
        reviewRequested: [{ id: viewerId, login: "me" }],
        reviewed: [{ id: viewerId, login: "me" }],
      },
    }),
    buildPr({
      _id: "other-account",
      account: { id: 3, login: "globex", type: "Organization" },
      creator: { id: viewerId, login: "me" },
    }),
    buildPr({
      _id: "mine-closed",
      isClosed: true,
      isMerged: true,
      creator: { id: viewerId, login: "me" },
    }),
  ];

  beforeAll(async () => {
    stores = await createTestMongoStores();
    // one number each: (account, repo, number) is unique
    const numbered = documents.map((pr, index) => ({
      ...pr,
      pr: { number: index + 1 },
    }));
    await stores.db
      .collection("prs")
      .insertMany(numbered as unknown as Record<string, unknown>[]);
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it.each(prBucketsInOrder)(
    "matches mongo for %s",
    async (bucket: PrBucket) => {
      const { criteria } = buildPrBucketQuery(bucket, viewer);
      const fromMongo = await stores.prs.findAll(criteria);

      const fromDetail = documents
        .filter((pr) => toPrDetail(pr).myBuckets.includes(bucket))
        .map((pr) => pr._id);

      expect(fromDetail.toSorted()).toEqual(
        fromMongo.map((pr) => pr._id).toSorted(),
      );
    },
  );

  it("puts each fixture on the expected buckets", () => {
    const bucketsOf = (id: string) =>
      toPrDetail(documents.find((pr) => pr._id === id)!).myBuckets;

    expect(bucketsOf("nobody")).toEqual([]);
    expect(bucketsOf("asked-of-me")).toEqual(["requested-reviews"]);
    expect(bucketsOf("asked-of-my-team")).toEqual(["requested-reviews"]);
    expect(bucketsOf("asked-of-me-again")).toEqual(["re-requested-reviews"]);
    expect(bucketsOf("mine-ready")).toEqual(["ready-to-merge"]);
    expect(bucketsOf("mine-draft")).toEqual(["drafts"]);
    expect(bucketsOf("other-account")).toEqual([]);
    expect(bucketsOf("mine-closed")).toEqual([]);
  });
});
