import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrCycleStep, PrCycleTimes } from "@reviewflow/modules";
import { explainPrStatsPipeline } from "../tests/explainPrStatsPipeline.ts";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import {
  buildPrCycleTimesPipeline,
  readPrCycleTimes,
  toPrCycleTimes,
} from "./prCycleTimes.ts";
import { prCycleTimesIndex } from "./prStatsIndexes.ts";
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
  { step: "firstReview", points: [] },
  { step: "approval", points: [] },
  { step: "merge", points: [] },
];

describe("toPrCycleTimes", () => {
  const row = (start: string, merge: number[]) => ({
    _id: new Date(`${start}T00:00:00Z`),
    firstReview: [],
    approval: [],
    merge,
  });
  const mergeOf = (...rows: ReturnType<typeof row>[]): PrCycleTimes =>
    toPrCycleTimes(rows).at(-1)!;

  it("takes the median, which one endless pull request does not move", () => {
    expect(mergeOf(row("2026-12-07", [5000, 1000, 9_000_000]))).toEqual({
      step: "merge",
      overall: { medianMs: 5000, count: 3 },
      points: [{ start: "2026-12-07", medianMs: 5000, count: 3 }],
    });
  });

  it("takes the middle of the two central delays of an even count", () => {
    expect(mergeOf(row("2026-12-07", [40, 10, 20, 31])).overall).toEqual({
      medianMs: 26,
      count: 4,
    });
  });

  it("sorts delays as numbers", () => {
    expect(mergeOf(row("2026-12-07", [100, 9, 20])).overall?.medianMs).toBe(20);
  });

  it("times the range on its pull requests, not on the medians of its periods", () => {
    const merge = mergeOf(
      row("2026-12-07", [100]),
      row("2026-11-30", [10, 10, 10, 10]),
    );

    expect(merge.overall).toEqual({ medianMs: 10, count: 5 });
    expect(merge.points.map(({ start }) => start)).toEqual([
      "2026-11-30",
      "2026-12-07",
    ]);
  });
});

describe("readPrCycleTimes on a real mongod", () => {
  let stores: TestMongoStores;

  const insertPrs = async (fixtures: PrFixture[]): Promise<void> => {
    await stores.db.collection("prs").insertMany(fixtures.map(toPrDocument));
  };

  const read = (
    params: PrStatsReadParams,
    scope: ResolvedPrStatsScope,
  ): Promise<PrCycleTimes[]> =>
    readPrCycleTimes({ mongoStores: stores, params, scope });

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
    stores = await createTestMongoStores();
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
      },
      {
        step: "approval",
        overall: { medianMs: dayMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: dayMs, count: 1 }],
      },
      {
        step: "merge",
        overall: { medianMs: 5 * dayMs, count: 1 },
        points: [{ start: "2026-12-07", medianMs: 5 * dayMs, count: 1 }],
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
    expect(firstReview).toEqual({ step: "firstReview", points: [] });
    expect(approval).toEqual({ step: "approval", points: [] });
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

  it("times nothing for a scope selecting nothing, without a query", async () => {
    const unreachable: any = {
      connection: {
        getConnection: () => Promise.reject(new Error("must not be read")),
      },
    };

    expect(
      await readPrCycleTimes({
        mongoStores: unreachable,
        params: perWeek,
        scope: { accountIds: [org], creatorIds: [] },
      }),
    ).toEqual(nothingTimed);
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
        const pipeline = buildPrCycleTimesPipeline(params, scope);
        expect(pipeline.hint).toBe(prCycleTimesIndex);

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
        const pipeline = buildPrCycleTimesPipeline(params, {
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
