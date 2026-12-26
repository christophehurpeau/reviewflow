import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import nock from "nock";
import { ProbotOctokit } from "probot";
import type { BackfillPrReviewDatesReport } from "./backfillPrReviewDates.ts";
import { backfillPrReviewDates } from "./backfillPrReviewDates.ts";

const account = { id: 1, login: "reviewflow", type: "Organization" };
const repositoryId = 2;
const installationId = 7;
const jane = { id: 10, login: "jane", type: "User" };
const bob = { id: 11, login: "bob", type: "User" };
const copilot = { id: 12, login: "copilot[bot]", type: "Bot" };
const copilotReviewed = {
  ...copilot,
  firstSubmittedAt: new Date("2026-06-02T11:00:00Z"),
};
const machineUser = { id: 13, login: "ci", type: "User" };

const createdAt = new Date("2026-06-01T10:00:00Z");
const readyAt = new Date("2026-06-02T10:00:00Z");
const reviewedAt = new Date("2026-06-03T10:00:00Z");
const approvedAt = new Date("2026-06-04T10:00:00Z");
const closedAt = new Date("2026-06-05T10:00:00Z");
const updated = new Date("2026-06-06T08:00:00Z");

const emptyCounts = {
  firstReviews: 0,
  approvals: 0,
  readyDates: 0,
  reviewers: 0,
  sentBackCounts: 0,
  skipped: 0,
};

const emptyReviews = {
  approved: [],
  changesRequested: [],
  dismissed: [],
  commented: [],
  reviewRequested: [],
  teamReviewRequested: [],
  reviewed: [],
};
const approvedByBob = { ...emptyReviews, approved: [bob] };
const bobReviewed = {
  ...bob,
  endedAt: approvedAt,
  firstSubmittedAt: reviewedAt,
  submittedAt: approvedAt,
};
/** a document that lacks nothing */
const completeFields = {
  flowDates: { createdAt, openedAt: createdAt, readyAt, closedAt },
  reviews: { ...approvedByBob, reviewed: [bobReviewed] },
  sentBackCount: 0,
};

const flowDates = { createdAt, openedAt: createdAt, readyAt, closedAt };

const reviewNode = (
  { id, login, type }: typeof jane,
  state: string,
  submittedAt: Date,
) => ({
  state,
  submittedAt: submittedAt.toISOString(),
  commit: { oid: `commit-${submittedAt.getTime()}` },
  // graphql names an app without its `[bot]`
  author: {
    __typename: type,
    login: login.replace("[bot]", ""),
    databaseId: id,
  },
});

const bobsReviews = [
  reviewNode(bob, "COMMENTED", reviewedAt),
  reviewNode(bob, "APPROVED", approvedAt),
];

interface PullRequestNodeOptions {
  reviews?: object[];
  nextCursor?: string;
  readyEvents?: { createdAt: string }[];
}

const pullRequestNode = ({
  reviews = bobsReviews,
  nextCursor,
  readyEvents = [],
}: PullRequestNodeOptions = {}) => ({
  createdAt: createdAt.toISOString(),
  author: { __typename: "User", login: jane.login, databaseId: jane.id },
  readyEvents: { nodes: readyEvents },
  reviews: {
    pageInfo: {
      hasNextPage: nextCursor !== undefined,
      endCursor: nextCursor ?? null,
    },
    nodes: reviews,
  },
});

interface AnswerOptions {
  databaseId?: number;
  /** of the rate limit, out of 5000 */
  remaining?: number;
  errors?: object[];
}

describe("backfillPrReviewDates", () => {
  let stores: TestMongoStores;
  let queries: string[];
  const octokit = new ProbotOctokit({
    auth: { token: "test" },
    retry: { enabled: false },
    throttle: { enabled: false },
  });
  const auth = vi.fn(() => Promise.resolve(octokit));

  const collection = (name: string) =>
    stores.db.collection<{ _id: number | string; [key: string]: unknown }>(
      name,
    );

  const insertPr = (number: number, fields: object = {}) =>
    collection("prs").insertOne({
      _id: `pr-${number}`,
      account,
      repo: { id: repositoryId, name: "api" },
      pr: { number },
      creator: jane,
      isClosed: true,
      isMerged: true,
      flowDates,
      reviews: approvedByBob,
      updated,
      ...fields,
    });

  const readPr = (number: number) =>
    collection("prs").findOne({ _id: `pr-${number}` });

  const mockAnswer = (
    pullRequests: Record<`pr${number}`, object | null>,
    { databaseId = repositoryId, remaining = 5000, errors }: AnswerOptions = {},
  ) =>
    nock("https://api.github.com")
      .post("/graphql", (body: { query: string }) => {
        queries.push(body.query);
        return true;
      })
      .reply(200, {
        data: {
          rateLimit: { limit: 5000, remaining },
          repository: { databaseId, ...pullRequests },
        },
        ...(errors ? { errors } : {}),
      });

  const run = (dryRun = false): Promise<BackfillPrReviewDatesReport[]> =>
    backfillPrReviewDates({ mongoStores: stores, auth, dryRun });

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    auth.mockClear();
    queries = [];
    nock.disableNetConnect();
    await Promise.all(
      ["prs", "orgs", "repositories", "accountOptions"].map((name) =>
        collection(name).deleteMany({}),
      ),
    );
    await collection("orgs").insertOne({
      _id: account.id,
      login: account.login,
      installationId,
    });
    await collection("repositories").insertOne({
      _id: repositoryId,
      account,
      fullName: "reviewflow/api",
    });
    await collection("accountOptions").insertOne({
      _id: account.id,
      options: { botUsers: [{ id: machineUser.id, login: "ci" }] },
    });
  });

  afterEach(() => {
    const pendingMocks = nock.pendingMocks();
    nock.cleanAll();
    expect(pendingMocks).toEqual([]);
  });

  it("fills the first review and the approval, and changes nothing else", async () => {
    await insertPr(1);
    mockAnswer({ pr1: pullRequestNode() });
    const before = await readPr(1);

    expect(await run()).toEqual([
      {
        ...emptyCounts,
        fullName: "reviewflow/api",
        candidates: 1,
        firstReviews: 1,
        approvals: 1,
        reviewers: 1,
        sentBackCounts: 1,
      },
    ]);
    expect(auth).toHaveBeenCalledWith(installationId);
    expect(await readPr(1)).toEqual({
      ...before,
      flowDates: { ...flowDates, firstReviewedAt: reviewedAt, approvedAt },
      reviews: { ...approvedByBob, reviewed: [bobReviewed] },
      sentBackCount: 0,
    });
  });

  it("never replaces a date the webhooks stored", async () => {
    const storedFirstReview = new Date("2026-06-03T09:59:58Z");
    await insertPr(1, {
      flowDates: { ...flowDates, firstReviewedAt: storedFirstReview },
    });
    mockAnswer({ pr1: pullRequestNode() });

    expect(await run()).toMatchObject([{ firstReviews: 0, approvals: 1 }]);
    expect(await readPr(1)).toMatchObject({
      flowDates: { readyAt, firstReviewedAt: storedFirstReview, approvedAt },
    });
  });

  it.each([
    ["nobody reviewed", { reviews: emptyReviews }],
    [
      "only its author and bots reviewed",
      {
        reviews: {
          ...emptyReviews,
          commented: [jane, copilot, machineUser],
          reviewed: [jane, copilot, machineUser].map((reviewer) => ({
            ...reviewer,
            firstSubmittedAt: reviewedAt,
          })),
        },
        sentBackCount: 0,
      },
    ],
    [
      "a reviewer was only asked",
      { reviews: { ...emptyReviews, reviewRequested: [bob] } },
    ],
    ["has no opening date yet", { flowDates: undefined }],
    [
      "lacks nothing",
      {
        ...completeFields,
        flowDates: { ...flowDates, firstReviewedAt: reviewedAt, approvedAt },
      },
    ],
  ])("asks github nothing for a pull request that %s", async (name, fields) => {
    await insertPr(1, fields);

    expect(await run()).toEqual([]);
    expect(auth).not.toHaveBeenCalled();
  });

  it("looks at the review of someone asked again since", async () => {
    await insertPr(1, {
      reviews: {
        ...emptyReviews,
        reviewRequested: [bob],
        reviewed: [{ id: bob.id, login: bob.login }],
      },
    });
    mockAnswer({ pr1: pullRequestNode() });

    // the approval is not one reviewflow counts any more
    expect(await run()).toMatchObject([{ firstReviews: 1, approvals: 0 }]);
  });

  it("dates every reviewer, apps included, and counts what sent it back", async () => {
    await insertPr(1, {
      reviews: { ...approvedByBob, commented: [copilot] },
    });
    const changesRequestedAt = new Date("2026-06-03T12:00:00Z");
    mockAnswer({
      pr1: pullRequestNode({
        reviews: [
          reviewNode(copilot, "COMMENTED", copilotReviewed.firstSubmittedAt),
          reviewNode(bob, "CHANGES_REQUESTED", changesRequestedAt),
          reviewNode(bob, "APPROVED", approvedAt),
        ],
      }),
    });

    expect(await run()).toMatchObject([{ reviewers: 1, sentBackCounts: 1 }]);
    expect(await readPr(1)).toMatchObject({
      sentBackCount: 1,
      reviews: {
        approved: [bob],
        reviewed: [
          { ...copilotReviewed, submittedAt: copilotReviewed.firstSubmittedAt },
          { ...bobReviewed, firstSubmittedAt: changesRequestedAt },
        ],
      },
    });
  });

  it("dates the reviewers stored without a date", async () => {
    await insertPr(1, {
      ...completeFields,
      flowDates: { ...flowDates, firstReviewedAt: reviewedAt, approvedAt },
      reviews: {
        ...approvedByBob,
        reviewed: [{ id: bob.id, login: bob.login, submittedAt: approvedAt }],
      },
    });
    mockAnswer({ pr1: pullRequestNode() });

    expect(await run()).toEqual([
      {
        ...emptyCounts,
        fullName: "reviewflow/api",
        candidates: 1,
        reviewers: 1,
      },
    ]);
  });

  describe("the ready date of a merged pull request", () => {
    const noReview = { reviews: emptyReviews };
    const { readyAt: _, ...withoutReadyAt } = flowDates;

    it("is the last time it left draft or was reopened", async () => {
      await insertPr(1, { ...noReview, flowDates: withoutReadyAt });
      mockAnswer({
        pr1: pullRequestNode({
          reviews: [],
          readyEvents: [{ createdAt: readyAt.toISOString() }],
        }),
      });

      expect(await run()).toMatchObject([{ readyDates: 1, firstReviews: 0 }]);
      expect(await readPr(1)).toMatchObject({ flowDates });
    });

    it("is its opening when it never was a draft", async () => {
      await insertPr(1, { ...noReview, flowDates: withoutReadyAt });
      mockAnswer({ pr1: pullRequestNode({ reviews: [] }) });

      await run();

      expect(await readPr(1)).toMatchObject({
        flowDates: { ...flowDates, readyAt: createdAt },
      });
    });

    it("replaces one set after the merge", async () => {
      await insertPr(1, {
        ...noReview,
        flowDates: { ...flowDates, readyAt: updated },
      });
      mockAnswer({ pr1: pullRequestNode({ reviews: [] }) });

      await run();

      expect(await readPr(1)).toMatchObject({
        flowDates: { ...flowDates, readyAt: createdAt },
      });
    });

    it("is left unknown on a pull request that is not merged", async () => {
      await insertPr(1, {
        ...noReview,
        isMerged: false,
        flowDates: withoutReadyAt,
      });

      expect(await run()).toEqual([]);
    });
  });

  it("reads the next reviews of a pull request having more than a page", async () => {
    await insertPr(1);
    mockAnswer({
      pr1: pullRequestNode({
        reviews: [reviewNode(bob, "COMMENTED", reviewedAt)],
        nextCursor: 'cursor"1',
      }),
    });
    mockAnswer({
      pr1: pullRequestNode({
        reviews: [reviewNode(bob, "APPROVED", approvedAt)],
      }),
    });

    expect(await run()).toMatchObject([{ firstReviews: 1, approvals: 1 }]);
    expect(queries[0]).toContain("after: null");
    expect(queries[1]).toContain(String.raw`after: "cursor\"1"`);
  });

  it("asks for 50 pull requests at once", async () => {
    await Promise.all(
      Array.from({ length: 51 }, (_, index) => insertPr(index + 1)),
    );
    const answers = (from: number, to: number) =>
      Object.fromEntries(
        Array.from({ length: to - from + 1 }, (_, index) => [
          `pr${from + index}`,
          pullRequestNode(),
        ]),
      );
    mockAnswer(answers(1, 51));
    mockAnswer(answers(1, 51));

    expect(await run()).toMatchObject([{ firstReviews: 51, approvals: 51 }]);
    expect(
      queries.map((query) => query.match(/pullRequest\(number/g)?.length),
    ).toEqual([50, 1]);
  });

  it("stops the installation at half its rate limit, keeping what it wrote", async () => {
    await Promise.all(
      Array.from({ length: 51 }, (_, index) => insertPr(index + 1)),
    );
    await collection("repositories").insertOne({
      _id: 3,
      account,
      fullName: "reviewflow/web",
    });
    await insertPr(100, { repo: { id: 3, name: "web" } });
    mockAnswer(
      Object.fromEntries(
        Array.from({ length: 51 }, (_, index) => [
          `pr${index + 1}`,
          pullRequestNode(),
        ]),
      ),
      { remaining: 2499 },
    );

    const error = expect.stringContaining("rate limit");
    expect(await run()).toMatchObject([
      { fullName: "reviewflow/api", firstReviews: 50, error },
      { fullName: "reviewflow/web", firstReviews: 0, error },
    ]);
  });

  it("skips a pull request github no longer has, not the others", async () => {
    await insertPr(1);
    await insertPr(2);
    mockAnswer(
      { pr1: null, pr2: pullRequestNode() },
      {
        errors: [
          {
            type: "NOT_FOUND",
            path: ["repository", "pr1"],
            message: "Could not resolve to a PullRequest with the number of 1.",
          },
        ],
      },
    );

    expect(await run()).toMatchObject([{ firstReviews: 1, skipped: 1 }]);
    expect(await readPr(2)).toMatchObject({ flowDates: { approvedAt } });
  });

  it("goes on with the next repository after another error", async () => {
    await insertPr(1);
    mockAnswer(
      { pr1: null },
      { errors: [{ type: "FORBIDDEN", message: "Resource not accessible" }] },
    );

    expect(await run()).toMatchObject([
      { firstReviews: 0, error: expect.stringContaining("not accessible") },
    ]);
  });

  it("writes nothing from a repository that took the name", async () => {
    await insertPr(1);
    mockAnswer({ pr1: pullRequestNode() }, { databaseId: 99 });
    const before = await readPr(1);

    expect(await run()).toMatchObject([
      { firstReviews: 0, error: expect.stringContaining("another repository") },
    ]);
    expect(await readPr(1)).toEqual(before);
  });

  it("writes nothing in a dry run, and counts the same", async () => {
    await insertPr(1);
    mockAnswer({ pr1: pullRequestNode() });
    const before = await readPr(1);

    expect(await run(true)).toMatchObject([{ firstReviews: 1, approvals: 1 }]);
    expect(await readPr(1)).toEqual(before);
  });

  it("matches nothing when run again", async () => {
    await insertPr(1);
    mockAnswer({ pr1: pullRequestNode() });
    await run();

    expect(await run()).toEqual([]);
  });
});
