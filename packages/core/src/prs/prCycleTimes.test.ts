import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrCycleStep, PrCycleTimes } from "@reviewflow/modules";
import { explainPrStatsPipeline } from "../tests/explainPrStatsPipeline.ts";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import type { MergedPrFacts } from "./mergedPrFacts.ts";
import {
  buildMergedPrFactsPipeline,
  readMergedPrFacts,
} from "./mergedPrFacts.ts";
import { toPrCycleTimes } from "./prCycleTimes.ts";
import { toPrReviewResults } from "./prReviewResults.ts";
import { mergedPrFactsIndex } from "./prStatsIndexes.ts";
import type {
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "./prStatsPipeline.ts";
import { toFlowDatesSet } from "./statsWeeks.ts";

const minuteMs = 60 * 1000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;

const org = 1;
const otherOrg = 2;
const api = 10;
const web = 11;
const alice = 42;
const bob = 43;
const carol = 44;
const renovate = 90;

interface PrFixture {
  account?: number;
  repo?: number;
  creator?: number;
  creatorType?: "Bot" | "User";
  isMerged?: boolean;
  /** `null`: as stored for a date unknown at the insertion */
  readyAt?: string | null;
  firstReviewedAt?: string | null;
  approvedAt?: string | null;
  closedAt: string;
  sentBackCount?: number;
  changes?: { additions: number; deletions: number };
}

const toDate = (iso: string | null): Date | null =>
  iso === null ? null : new Date(iso);

let nextPrNumber = 1;

const toPrDocument = ({
  account = org,
  repo = api,
  creator = alice,
  creatorType = "User",
  isMerged = true,
  readyAt,
  firstReviewedAt,
  approvedAt,
  closedAt,
  sentBackCount,
  changes,
}: PrFixture): Record<string, unknown> => {
  const number = nextPrNumber++;
  const createdAt = new Date("2026-11-01T09:00:00Z");
  const { flowDates, ...weeks } = toFlowDatesSet({
    createdAt,
    openedAt: createdAt,
    closedAt: new Date(closedAt),
  });
  return {
    _id: `pr-${number}`,
    account: { id: account, login: `org-${account}`, type: "Organization" },
    repo: { id: repo, name: `org-${account}/repo-${repo}` },
    pr: { number },
    isClosed: true,
    isMerged,
    creator: { id: creator, login: `user-${creator}`, type: creatorType },
    ...weeks,
    ...(sentBackCount === undefined ? {} : { sentBackCount }),
    ...(changes ? { changesInformation: { changedFiles: 1, ...changes } } : {}),
    flowDates: {
      ...flowDates,
      ...(readyAt === undefined ? {} : { readyAt: toDate(readyAt) }),
      ...(firstReviewedAt === undefined
        ? {}
        : { firstReviewedAt: toDate(firstReviewedAt) }),
      ...(approvedAt === undefined ? {} : { approvedAt: toDate(approvedAt) }),
    },
  };
};

const perWeek: PrStatsReadParams = {
  granularity: "week",
  from: new Date("2026-11-02T00:00:00Z"),
  includeBots: true,
};
const perDay: PrStatsReadParams = { ...perWeek, granularity: "day" };
const everyoneInOrg: ResolvedPrStatsScope = { accountIds: [org] };

const nothingTimed: PrCycleTimes[] = [
  { step: "firstReview", points: [], bySize: {} },
  { step: "approval", points: [], bySize: {} },
  { step: "merge", points: [], bySize: {} },
  { step: "mergeAfterApproval", points: [], bySize: {} },
];

const everyDay = {
  granularity: "week",
  measureDelay: (accountId: number, start: Date, end: Date) =>
    end.getTime() - start.getTime(),
} as const;

describe("toPrCycleTimes", () => {
  const readyAt = new Date("2026-11-20T00:00:00Z");
  const mergedAfter = (
    week: string,
    delayMs: number,
    changedLines?: number,
  ): MergedPrFacts => {
    const closedAt = new Date(`${week}T12:00:00Z`);
    return {
      accountId: org,
      readyAt: new Date(closedAt.getTime() - delayMs),
      closedAt,
      ...(changedLines === undefined ? {} : { changedLines }),
    };
  };
  const stepOf = (
    step: PrCycleStep,
    mergedPrs: MergedPrFacts[],
  ): PrCycleTimes =>
    toPrCycleTimes(mergedPrs, everyDay).find(
      (candidate) => candidate.step === step,
    )!;
  const mergeOf = (...mergedPrs: MergedPrFacts[]): PrCycleTimes =>
    stepOf("merge", mergedPrs);

  it("takes the median, which one endless pull request does not move", () => {
    expect(
      mergeOf(
        ...[5000, 1000, 9_000_000].map((delayMs) =>
          mergedAfter("2026-12-07", delayMs),
        ),
      ),
    ).toEqual({
      step: "merge",
      overall: { medianMs: 5000, count: 3 },
      points: [{ start: "2026-12-07", medianMs: 5000, count: 3 }],
      bySize: {},
    });
  });

  it("takes the middle of the two central delays of an even count", () => {
    expect(
      mergeOf(
        ...[40, 10, 20, 31].map((delayMs) =>
          mergedAfter("2026-12-07", delayMs),
        ),
      ).overall,
    ).toEqual({ medianMs: 26, count: 4 });
  });

  it("sorts delays as numbers", () => {
    expect(
      mergeOf(
        ...[100, 9, 20].map((delayMs) => mergedAfter("2026-12-07", delayMs)),
      ).overall?.medianMs,
    ).toBe(20);
  });

  it("times the range on its pull requests, not on the medians of its periods", () => {
    const merge = mergeOf(
      mergedAfter("2026-12-07", 100),
      ...[10, 10, 10, 10].map((delayMs) => mergedAfter("2026-11-30", delayMs)),
    );

    expect(merge.overall).toEqual({ medianMs: 10, count: 5 });
    expect(merge.points.map(({ start }) => start)).toEqual([
      "2026-11-30",
      "2026-12-07",
    ]);
  });

  it("times each size apart, a size unknown in none", () => {
    expect(
      mergeOf(
        mergedAfter("2026-12-07", 10, 20),
        mergedAfter("2026-12-07", 30, 100),
        mergedAfter("2026-12-07", 900, 2000),
        mergedAfter("2026-12-07", 50),
      ).bySize,
    ).toEqual({
      small: { medianMs: 20, count: 2 },
      large: { medianMs: 900, count: 1 },
    });
  });

  it("times the merge from the approval, or from the draft it was approved as", () => {
    const at = (hours: number): Date =>
      new Date(readyAt.getTime() + hours * hourMs);
    const approvedThenMerged = (
      ready: number,
      approved: number,
      closed: number,
    ): number | undefined =>
      stepOf("mergeAfterApproval", [
        {
          accountId: org,
          readyAt: at(ready),
          approvedAt: at(approved),
          closedAt: at(closed),
        },
      ]).overall?.medianMs;

    expect(approvedThenMerged(0, 5, 7)).toBe(2 * hourMs);
    expect(approvedThenMerged(5, 0, 8)).toBe(3 * hourMs);
    expect(approvedThenMerged(0, 9, 8)).toBeUndefined();
  });

  it("measures with the calendar of the account of each pull request", () => {
    const prs = [
      mergedAfter("2026-12-07", 1000),
      { ...mergedAfter("2026-12-07", 1000), accountId: otherOrg },
    ];
    const merge = toPrCycleTimes(prs, {
      granularity: "week",
      measureDelay: (accountId) => (accountId === org ? 200 : 400),
    })[2];
    expect(merge?.overall).toEqual({ medianMs: 300, count: 2 });
  });
});

describe("toPrReviewResults", () => {
  const closedAt = new Date("2026-12-08T12:00:00Z");
  const before = new Date("2026-12-08T10:00:00Z");
  const after = new Date("2026-12-08T14:00:00Z");
  const merged: MergedPrFacts = { accountId: org, closedAt };

  it("counts what the merge went without, one after it being without", () => {
    const results = toPrReviewResults(
      [
        { ...merged, firstReviewedAt: before, approvedAt: before },
        { ...merged, firstReviewedAt: before, sentBackCount: 2 },
        { ...merged, firstReviewedAt: after, approvedAt: after },
        { ...merged, sentBackCount: 0, approvedAt: null },
      ],
      "week",
    );

    expect(results).toEqual([
      {
        result: "sentBack",
        overall: { count: 1, total: 4 },
        timesSentBack: { once: 0, twice: 1, more: 0 },
        points: [{ start: "2026-12-07", count: 1, total: 4 }],
      },
      {
        result: "noApproval",
        overall: { count: 3, total: 4 },
        points: [{ start: "2026-12-07", count: 3, total: 4 }],
      },
      {
        result: "noReview",
        overall: { count: 2, total: 4 },
        points: [{ start: "2026-12-07", count: 2, total: 4 }],
      },
    ]);
  });

  it("has no share of nothing", () => {
    expect(toPrReviewResults([], "week")).toEqual([
      {
        result: "sentBack",
        timesSentBack: { once: 0, twice: 0, more: 0 },
        points: [],
      },
      { result: "noApproval", points: [] },
      { result: "noReview", points: [] },
    ]);
  });
});

describe("readMergedPrFacts on a real mongod", () => {
  let stores: TestMongoStores;

  const insertPrs = async (fixtures: PrFixture[]): Promise<void> => {
    await stores.db.collection("prs").insertMany(fixtures.map(toPrDocument));
  };

  const read = async (
    params: PrStatsReadParams,
    scope: ResolvedPrStatsScope,
  ): Promise<PrCycleTimes[]> =>
    toPrCycleTimes(
      await readMergedPrFacts({ mongoStores: stores, params, scope }),
      { ...everyDay, granularity: params.granularity },
    );

  const readStep = async (
    step: PrCycleStep,
    params = perWeek,
    scope = everyoneInOrg,
  ): Promise<PrCycleTimes> => {
    const times = await read(params, scope);
    return times.find((candidate) => candidate.step === step)!;
  };

  /** how many pull requests the merge is timed on */
  const countMerged = async (
    params: PrStatsReadParams,
    scope: ResolvedPrStatsScope,
  ): Promise<number | undefined> => {
    const { overall } = await readStep("merge", params, scope);
    return overall?.count;
  };

  beforeAll(async () => {
    stores = await createTestMongoStores({ mongod: true });
  });

  beforeEach(async () => {
    await stores.db.collection("prs").deleteMany({});
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("times each step from the day the pull request was ready, by merge week", async () => {
    await insertPrs([
      {
        readyAt: "2026-12-03T09:00:00Z",
        firstReviewedAt: "2026-12-03T10:00:00Z",
        approvedAt: "2026-12-04T09:00:00Z",
        closedAt: "2026-12-08T09:00:00Z",
      },
    ]);

    expect(await read(perWeek, everyoneInOrg)).toEqual([
      {
        step: "firstReview",
        overall: { medianMs: hourMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: hourMs, count: 1 }],
        bySize: {},
      },
      {
        step: "approval",
        overall: { medianMs: dayMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: dayMs, count: 1 }],
        bySize: {},
      },
      {
        step: "merge",
        overall: { medianMs: 5 * dayMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: 5 * dayMs, count: 1 }],
        bySize: {},
      },
      {
        step: "mergeAfterApproval",
        overall: { medianMs: 4 * dayMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: 4 * dayMs, count: 1 }],
        bySize: {},
      },
    ]);
  });

  it("leaves a pull request merged without a step out of that step only", async () => {
    await insertPrs([
      { readyAt: "2026-12-08T09:00:00Z", closedAt: "2026-12-08T10:00:00Z" },
      {
        readyAt: "2026-12-08T09:00:00Z",
        firstReviewedAt: null,
        approvedAt: null,
        closedAt: "2026-12-08T10:00:00Z",
      },
    ]);

    const [firstReview, approval, merge] = await read(perWeek, everyoneInOrg);
    expect(firstReview).toEqual({
      step: "firstReview",
      points: [],
      bySize: {},
    });
    expect(approval).toEqual({ step: "approval", points: [], bySize: {} });
    expect(merge!.overall).toEqual({ medianMs: hourMs, count: 2 });
  });

  it("leaves out a step reached before the pull request was last ready", async () => {
    await insertPrs([
      {
        firstReviewedAt: "2026-12-07T09:00:00Z",
        readyAt: "2026-12-08T09:00:00Z",
        approvedAt: "2026-12-08T10:00:00Z",
        closedAt: "2026-12-08T11:00:00Z",
      },
    ]);

    const [firstReview, approval] = await read(perWeek, everyoneInOrg);
    expect(firstReview).not.toHaveProperty("overall");
    expect(approval!.overall).toEqual({ medianMs: hourMs, count: 1 });
  });

  it("leaves out a review submitted after the merge", async () => {
    await insertPrs([
      {
        readyAt: "2026-12-08T09:00:00Z",
        closedAt: "2026-12-08T10:00:00Z",
        firstReviewedAt: "2026-12-09T10:00:00Z",
      },
    ]);

    expect(await readStep("firstReview")).not.toHaveProperty("overall");
  });

  it.each([
    ["absent", undefined],
    ["null", null],
  ])(
    "does not time a pull request whose ready date is %s",
    async (name, readyAt) => {
      await insertPrs([
        {
          readyAt,
          firstReviewedAt: "2026-12-08T09:30:00Z",
          approvedAt: null,
          closedAt: "2026-12-08T10:00:00Z",
        },
      ]);

      expect(await read(perWeek, everyoneInOrg)).toEqual(nothingTimed);
    },
  );

  it("does not time a pull request closed without a merge", async () => {
    await insertPrs([
      {
        isMerged: false,
        readyAt: "2026-12-08T09:00:00Z",
        closedAt: "2026-12-08T10:00:00Z",
      },
    ]);

    expect(await read(perWeek, everyoneInOrg)).toEqual(nothingTimed);
  });

  it("times per UTC day, from the day asked", async () => {
    const readyAt = "2026-12-01T00:00:00Z";
    await insertPrs([
      // the same week as `from`, the day before it
      { readyAt, closedAt: "2026-12-01T23:59:59Z" },
      { readyAt, closedAt: "2026-12-02T00:00:00Z" },
      { readyAt, closedAt: "2026-12-04T00:00:00Z" },
    ]);

    expect(
      await readStep("merge", {
        ...perDay,
        from: new Date("2026-12-02T00:00:00Z"),
      }),
    ).toEqual({
      step: "merge",
      overall: { medianMs: 2 * dayMs, count: 2 },
      points: [
        { start: "2026-12-02", medianMs: dayMs, count: 1 },
        { start: "2026-12-04", medianMs: 3 * dayMs, count: 1 },
      ],
      bySize: {},
    });
  });

  it("only times the pull requests in scope", async () => {
    const dates = {
      readyAt: "2026-12-08T09:00:00Z",
      closedAt: "2026-12-08T10:00:00Z",
    };
    await insertPrs([
      { creator: alice, repo: api, ...dates },
      { creator: bob, repo: web, ...dates },
      { creator: carol, repo: web, ...dates },
      { creator: renovate, creatorType: "Bot", ...dates },
      { account: otherOrg, creator: alice, ...dates },
    ]);

    expect(await countMerged(perWeek, everyoneInOrg)).toBe(4);
    expect(
      await countMerged({ ...perWeek, includeBots: false }, everyoneInOrg),
    ).toBe(3);
    expect(
      await countMerged({ ...perWeek, repoIds: [web] }, everyoneInOrg),
    ).toBe(2);
    expect(
      await countMerged(perWeek, {
        accountIds: [org],
        creatorIds: [bob, carol],
      }),
    ).toBe(2);
    expect(
      await countMerged(perWeek, {
        accountIds: [org, otherOrg],
        creatorIds: [alice],
      }),
    ).toBe(2);
  });

  it("reads the size and how many times a pull request was sent back", async () => {
    await insertPrs([
      {
        closedAt: "2026-12-08T10:00:00Z",
        sentBackCount: 2,
        changes: { additions: 120, deletions: 30 },
      },
      { closedAt: "2026-12-08T11:00:00Z" },
    ]);

    const facts = await readMergedPrFacts({
      mongoStores: stores,
      params: perWeek,
      scope: everyoneInOrg,
    });

    expect(
      facts
        .toSorted((a, b) => a.closedAt.getTime() - b.closedAt.getTime())
        .map(({ changedLines, sentBackCount }) => ({
          changedLines: changedLines ?? null,
          sentBackCount: sentBackCount ?? null,
        })),
    ).toEqual([
      { changedLines: 150, sentBackCount: 2 },
      { changedLines: null, sentBackCount: null },
    ]);
  });

  it("times nothing for a scope selecting nothing, without a query", async () => {
    const unreachable: any = {
      connection: {
        getConnection: () => Promise.reject(new Error("must not be read")),
      },
    };

    expect(
      await readMergedPrFacts({
        mongoStores: unreachable,
        params: perWeek,
        scope: { accountIds: [org], creatorIds: [] },
      }),
    ).toEqual([]);
  });

  describe("query plans", () => {
    const team: ResolvedPrStatsScope = {
      accountIds: [org],
      creatorIds: [alice, bob],
    };

    beforeEach(async () => {
      const from = perWeek.from.getTime();
      await insertPrs(
        Array.from({ length: 600 }, (_, index): PrFixture => {
          const readyAt = from - 30 * dayMs + index * 0.1 * dayMs;
          const after = (hours: number): string =>
            new Date(readyAt + hours * hourMs).toISOString();
          return {
            account: index % 5 === 0 ? otherOrg : org,
            repo: api + (index % 3),
            creator: alice + (index % 4),
            creatorType: index % 7 === 0 ? "Bot" : "User",
            isMerged: index % 4 !== 0,
            readyAt: after(0),
            ...(index % 6 === 0
              ? {}
              : { firstReviewedAt: after(1), approvedAt: after(2) }),
            closedAt: after(24),
          };
        }),
      );
    });

    it.each(
      [perWeek, perDay].flatMap((params) => [
        { name: "everyone", params, scope: everyoneInOrg },
        {
          name: "everyone but the bots",
          params: { ...params, includeBots: false },
          scope: everyoneInOrg,
        },
        {
          name: "some repositories",
          params: { ...params, repoIds: [api, web] },
          scope: everyoneInOrg,
        },
        { name: "a team", params, scope: team },
      ]),
    )(
      "answers $name per $params.granularity from the index alone",
      async ({ params, scope }) => {
        const pipeline = buildMergedPrFactsPipeline(params, scope);
        expect(pipeline.hint).toBe(mergedPrFactsIndex);

        const { stages, docsExamined } = await explainPrStatsPipeline(
          stores,
          pipeline,
        );

        expect(stages).toContain("IXSCAN");
        expect(stages).not.toContain("COLLSCAN");
        expect(stages).not.toContain("FETCH");
        expect(docsExamined).toBe(0);
      },
    );

    it.each([perWeek, perDay])(
      "never scans the collection for one person per $granularity",
      async (params) => {
        const pipeline = buildMergedPrFactsPipeline(params, {
          accountIds: [org, otherOrg],
          creatorIds: [alice],
        });
        expect(pipeline.hint).toBeUndefined();

        const { stages } = await explainPrStatsPipeline(stores, pipeline);

        expect(stages).toContain("IXSCAN");
        expect(stages).not.toContain("COLLSCAN");
      },
    );
  });
});
