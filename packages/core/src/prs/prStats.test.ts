import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrStatsPoint } from "@reviewflow/modules";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import type {
  PrStatsPipeline,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "./prStats.ts";
import {
  buildPrStatsPipelines,
  readPrStats,
  toPrOutcome,
  toPrStatsPoints,
} from "./prStats.ts";
import { prStatsIndexes } from "./prStatsIndexes.ts";
import type { PrFlowDates } from "./statsWeeks.ts";
import { toFlowDatesSet } from "./statsWeeks.ts";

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
  createdAt: string;
  closedAt?: string;
  /** `unknown`: a closed document written before `isMerged` was stored */
  isMerged?: boolean | "unknown";
}

let nextPrNumber = 1;

const toPrDocument = ({
  account = org,
  repo = api,
  creator = alice,
  creatorType = "User",
  createdAt,
  closedAt,
  isMerged = closedAt !== undefined,
}: PrFixture): Record<string, unknown> => {
  const number = nextPrNumber++;
  const flowDates: PrFlowDates = {
    createdAt: new Date(createdAt),
    openedAt: new Date(createdAt),
    ...(closedAt ? { closedAt: new Date(closedAt) } : {}),
  };
  return {
    _id: `pr-${number}`,
    account: { id: account, login: `org-${account}`, type: "Organization" },
    repo: { id: repo, name: `org-${account}/repo-${repo}` },
    pr: { number },
    isClosed: closedAt !== undefined,
    ...(isMerged === "unknown" ? {} : { isMerged }),
    creator: { id: creator, login: `user-${creator}`, type: creatorType },
    ...toFlowDatesSet(flowDates),
  };
};

const perWeek: PrStatsReadParams = {
  granularity: "week",
  from: new Date("2026-11-02T00:00:00Z"),
  includeBots: true,
};
const perDay: PrStatsReadParams = { ...perWeek, granularity: "day" };
const everyoneInOrg: ResolvedPrStatsScope = { accountIds: [org] };

const point = (
  start: string,
  overrides: Partial<PrStatsPoint> = {},
): PrStatsPoint => ({
  start,
  merged: 0,
  closed: 0,
  ...overrides,
  opened: { merged: 0, closed: 0, open: 0, ...overrides.opened },
});

describe("toPrOutcome", () => {
  it.each([
    [{ isClosed: false, isMerged: false }, "open"],
    [{ isClosed: true, isMerged: true }, "merged"],
    [{ isClosed: true, isMerged: false }, "closed"],
    [{ isClosed: true }, "closed"],
  ] as const)("reads %j as %s", (facts, outcome) => {
    expect(toPrOutcome(facts)).toBe(outcome);
  });
});

describe("buildPrStatsPipelines", () => {
  it.each([
    ["everyone", everyoneInOrg],
    ["a team", { accountIds: [org], creatorIds: [alice, bob] }],
  ])("forces the stats indexes for %s", (name, scope) => {
    const { ended, opened } = buildPrStatsPipelines(perWeek, scope);

    expect(ended.hint).toBe(prStatsIndexes.ended);
    expect(opened.hint).toBe(prStatsIndexes.opened);
  });

  it("leaves the index to the planner for one person", () => {
    const { ended, opened } = buildPrStatsPipelines(perWeek, {
      accountIds: [org],
      creatorIds: [alice],
    });

    expect(ended.hint).toBeUndefined();
    expect(opened.hint).toBeUndefined();
  });
});

describe("toPrStatsPoints", () => {
  it("merges both groups into one point per period, oldest first", () => {
    const week1 = new Date("2026-11-30T00:00:00Z");
    const week2 = new Date("2026-12-07T00:00:00Z");

    expect(
      toPrStatsPoints({
        ended: [
          { _id: { period: week2, isMerged: true }, count: 3 },
          { _id: { period: week2, isMerged: false }, count: 1 },
          { _id: { period: week2 }, count: 2 },
        ],
        opened: [
          {
            _id: { period: week2, isClosed: false, isMerged: false },
            count: 4,
          },
          { _id: { period: week1, isClosed: true, isMerged: true }, count: 5 },
        ],
      }),
    ).toEqual([
      point("2026-11-30", { opened: { merged: 5, closed: 0, open: 0 } }),
      point("2026-12-07", {
        merged: 3,
        closed: 3,
        opened: { merged: 0, closed: 0, open: 4 },
      }),
    ]);
  });
});

describe("readPrStats on a real mongod", () => {
  let stores: TestMongoStores;

  const insertPrs = async (fixtures: PrFixture[]): Promise<void> => {
    await stores.db.collection("prs").insertMany(fixtures.map(toPrDocument));
  };

  const read = (
    params: PrStatsReadParams,
    scope: ResolvedPrStatsScope,
  ): Promise<PrStatsPoint[]> =>
    readPrStats({ mongoStores: stores, params, scope });

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  beforeEach(async () => {
    await stores.db.collection("prs").deleteMany({});
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("counts merged and closed by ending week, opened by opening week and outcome", async () => {
    await insertPrs([
      // opened the week of Nov 30, merged the week after
      { createdAt: "2026-12-02T09:00:00Z", closedAt: "2026-12-08T10:00:00Z" },
      // opened and merged the week of Dec 7
      { createdAt: "2026-12-07T00:00:00Z", closedAt: "2026-12-09T10:00:00Z" },
      // closed without merge
      {
        createdAt: "2026-12-01T09:00:00Z",
        closedAt: "2026-12-03T10:00:00Z",
        isMerged: false,
      },
      // still open
      { createdAt: "2026-12-08T09:00:00Z" },
    ]);

    expect(await read(perWeek, everyoneInOrg)).toEqual([
      point("2026-11-30", {
        closed: 1,
        opened: { merged: 1, closed: 1, open: 0 },
      }),
      point("2026-12-07", {
        merged: 2,
        opened: { merged: 1, closed: 0, open: 1 },
      }),
    ]);
  });

  it("never counts the pull requests of an account out of scope", async () => {
    await insertPrs([
      { createdAt: "2026-12-07T09:00:00Z", closedAt: "2026-12-08T09:00:00Z" },
      {
        account: otherOrg,
        createdAt: "2026-12-07T09:00:00Z",
        closedAt: "2026-12-08T09:00:00Z",
      },
      { account: otherOrg, creator: alice, createdAt: "2026-12-09T09:00:00Z" },
    ]);

    expect(await read(perWeek, everyoneInOrg)).toEqual([
      point("2026-12-07", {
        merged: 1,
        opened: { merged: 1, closed: 0, open: 0 },
      }),
    ]);
    expect(
      await read(perWeek, { accountIds: [org], creatorIds: [alice] }),
    ).toEqual([
      point("2026-12-07", {
        merged: 1,
        opened: { merged: 1, closed: 0, open: 0 },
      }),
    ]);
  });

  it("counts one person across the accounts in scope", async () => {
    await insertPrs([
      { creator: alice, createdAt: "2026-12-07T09:00:00Z" },
      { account: otherOrg, creator: alice, createdAt: "2026-12-08T09:00:00Z" },
      { creator: bob, createdAt: "2026-12-08T09:00:00Z" },
    ]);

    expect(
      await read(perWeek, { accountIds: [org, otherOrg], creatorIds: [alice] }),
    ).toEqual([
      point("2026-12-07", { opened: { merged: 0, closed: 0, open: 2 } }),
    ]);
  });

  it("counts the members of a team, and nobody else", async () => {
    await insertPrs([
      { creator: alice, createdAt: "2026-12-07T09:00:00Z" },
      { creator: bob, createdAt: "2026-12-08T09:00:00Z" },
      { creator: carol, createdAt: "2026-12-08T09:00:00Z" },
    ]);

    expect(
      await read(perWeek, { accountIds: [org], creatorIds: [alice, bob] }),
    ).toEqual([
      point("2026-12-07", { opened: { merged: 0, closed: 0, open: 2 } }),
    ]);
  });

  it("keeps to the chosen repositories", async () => {
    await insertPrs([
      { repo: api, createdAt: "2026-12-07T09:00:00Z" },
      { repo: web, createdAt: "2026-12-08T09:00:00Z" },
      { repo: 12, createdAt: "2026-12-08T09:00:00Z" },
    ]);

    expect(
      await read({ ...perWeek, repoIds: [api, web] }, everyoneInOrg),
    ).toEqual([
      point("2026-12-07", { opened: { merged: 0, closed: 0, open: 2 } }),
    ]);
  });

  it("leaves the bots out unless asked", async () => {
    await insertPrs([
      { creator: alice, createdAt: "2026-12-07T09:00:00Z" },
      {
        creator: renovate,
        creatorType: "Bot",
        createdAt: "2026-12-08T09:00:00Z",
        closedAt: "2026-12-08T10:00:00Z",
      },
    ]);

    expect(
      await read({ ...perWeek, includeBots: false }, everyoneInOrg),
    ).toEqual([
      point("2026-12-07", { opened: { merged: 0, closed: 0, open: 1 } }),
    ]);
    expect(await read(perWeek, everyoneInOrg)).toEqual([
      point("2026-12-07", {
        merged: 1,
        opened: { merged: 1, closed: 0, open: 1 },
      }),
    ]);
  });

  it("counts a closed pull request whose merge is unknown as closed", async () => {
    await insertPrs([
      {
        createdAt: "2026-12-07T09:00:00Z",
        closedAt: "2026-12-08T09:00:00Z",
        isMerged: "unknown",
      },
    ]);

    expect(await read(perWeek, everyoneInOrg)).toEqual([
      point("2026-12-07", {
        closed: 1,
        opened: { merged: 0, closed: 1, open: 0 },
      }),
    ]);
  });

  it("reads an open pull request holding a null closing date as open", async () => {
    await insertPrs([{ createdAt: "2026-12-07T09:00:00Z" }]);
    await stores.db
      .collection("prs")
      .updateMany({}, { $set: { "flowDates.closedAt": null } });

    expect(await read(perDay, everyoneInOrg)).toEqual([
      point("2026-12-07", { opened: { merged: 0, closed: 0, open: 1 } }),
    ]);
  });

  it("reads the whole week holding `from`, and nothing before it", async () => {
    await insertPrs([
      { createdAt: "2026-11-29T23:59:59Z" },
      { createdAt: "2026-11-30T00:00:00Z" },
    ]);

    expect(
      await read(
        { ...perWeek, from: new Date("2026-12-03T00:00:00Z") },
        everyoneInOrg,
      ),
    ).toEqual([
      point("2026-11-30", { opened: { merged: 0, closed: 0, open: 1 } }),
    ]);
  });

  it("counts per UTC day, from the day asked", async () => {
    await insertPrs([
      // the same week as `from`, the day before it
      { createdAt: "2026-12-01T23:59:59Z", closedAt: "2026-12-01T23:59:59Z" },
      { createdAt: "2026-12-02T00:00:00Z", closedAt: "2026-12-02T23:59:59Z" },
      { createdAt: "2026-12-02T08:00:00Z", closedAt: "2026-12-04T09:00:00Z" },
    ]);

    expect(
      await read(
        { ...perDay, from: new Date("2026-12-02T00:00:00Z") },
        everyoneInOrg,
      ),
    ).toEqual([
      point("2026-12-02", {
        merged: 1,
        opened: { merged: 2, closed: 0, open: 0 },
      }),
      point("2026-12-04", { merged: 1 }),
    ]);
  });

  it("has the days of a week add up to that week", async () => {
    await insertPrs([
      // Monday 00:00 and Sunday 23:59 UTC: both ends of the week of Dec 7
      { createdAt: "2026-12-07T00:00:00Z", closedAt: "2026-12-07T00:00:00Z" },
      { createdAt: "2026-12-08T10:00:00Z", closedAt: "2026-12-10T10:00:00Z" },
      {
        createdAt: "2026-12-10T10:00:00Z",
        closedAt: "2026-12-13T23:59:59Z",
        isMerged: false,
      },
      { createdAt: "2026-12-13T23:59:59Z" },
      // the weeks around it
      { createdAt: "2026-12-06T23:59:59Z", closedAt: "2026-12-06T23:59:59Z" },
      { createdAt: "2026-12-14T00:00:00Z", closedAt: "2026-12-14T00:00:00Z" },
    ]);

    const weeks = await read(perWeek, everyoneInOrg);
    const days = await read(perDay, everyoneInOrg);
    const week = weeks.find(({ start }) => start === "2026-12-07");
    const daysOfWeek = days.filter(
      ({ start }) => start >= "2026-12-07" && start <= "2026-12-13",
    );
    const sum = (count: (day: PrStatsPoint) => number): number =>
      daysOfWeek.reduce((total, day) => total + count(day), 0);

    expect(week).toEqual(
      point("2026-12-07", {
        merged: 2,
        closed: 1,
        opened: { merged: 2, closed: 1, open: 1 },
      }),
    );
    expect(
      point("2026-12-07", {
        merged: sum((day) => day.merged),
        closed: sum((day) => day.closed),
        opened: {
          merged: sum((day) => day.opened.merged),
          closed: sum((day) => day.opened.closed),
          open: sum((day) => day.opened.open),
        },
      }),
    ).toEqual(week);
  });

  describe("a scope selecting nothing", () => {
    const unreachable: any = {
      connection: {
        getConnection: () => Promise.reject(new Error("must not be read")),
      },
    };

    it.each([
      ["no account", perWeek, { accountIds: [] }],
      ["a team without member", perWeek, { accountIds: [org], creatorIds: [] }],
      ["no repository", { ...perWeek, repoIds: [] }, { accountIds: [org] }],
    ] as const)(
      "answers %s with no point, without a query",
      async (name, params, scope) => {
        expect(
          await readPrStats({ mongoStores: unreachable, params, scope }),
        ).toEqual([]);
      },
    );
  });

  describe("query plans", () => {
    interface PlanSummary {
      stages: string[];
      docsExamined: number;
    }

    /** the winning plan only: mongo also reports the plans it rejected */
    const collectStages = (value: unknown, stages: string[] = []): string[] => {
      if (Array.isArray(value)) {
        value.forEach((item) => collectStages(item, stages));
      } else if (typeof value === "object" && value !== null) {
        for (const [key, child] of Object.entries(value)) {
          if (key === "rejectedPlans") continue;
          if (key === "stage" && typeof child === "string") stages.push(child);
          else collectStages(child, stages);
        }
      }
      return stages;
    };

    /** at the root, or under `$cursor` when the `$group` is not pushed down */
    const findDocsExamined = (explained: any): number =>
      explained.executionStats?.totalDocsExamined ??
      explained.stages?.[0]?.$cursor?.executionStats?.totalDocsExamined;

    const explain = async ({
      stages,
      hint,
    }: PrStatsPipeline): Promise<PlanSummary> => {
      const explained = await stores.db
        .collection("prs")
        .aggregate(stages, hint ? { hint } : {})
        .explain("executionStats");
      return {
        stages: collectStages(explained),
        docsExamined: findDocsExamined(explained),
      };
    };

    const team: ResolvedPrStatsScope = {
      accountIds: [org],
      creatorIds: [alice, bob],
    };
    const me: ResolvedPrStatsScope = {
      accountIds: [org, otherOrg],
      creatorIds: [alice],
    };
    const granularities = [perWeek, perDay];
    const pipelineNames = ["ended", "opened"] as const;

    beforeEach(async () => {
      const day = 24 * 60 * 60 * 1000;
      const from = perWeek.from.getTime();
      await insertPrs(
        Array.from({ length: 600 }, (_, index): PrFixture => {
          const createdAt = from - 30 * day + index * 0.1 * day;
          return {
            account: index % 5 === 0 ? otherOrg : org,
            repo: api + (index % 3),
            creator: alice + (index % 4),
            creatorType: index % 7 === 0 ? "Bot" : "User",
            createdAt: new Date(createdAt).toISOString(),
            ...(index % 6 === 0
              ? {}
              : { closedAt: new Date(createdAt + day).toISOString() }),
            isMerged: index % 4 !== 0,
          };
        }),
      );
    });

    it.each(
      granularities.flatMap((params) =>
        [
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
        ].flatMap((covered) =>
          pipelineNames.map((pipelineName) => ({
            ...covered,
            granularity: params.granularity,
            pipelineName,
          })),
        ),
      ),
    )(
      "answers $name per $granularity from the index alone ($pipelineName)",
      async ({ params, scope, pipelineName }) => {
        const pipelines = buildPrStatsPipelines(params, scope);

        const { stages, docsExamined } = await explain(pipelines[pipelineName]);

        expect(stages).toContain("IXSCAN");
        expect(stages).not.toContain("COLLSCAN");
        expect(stages).not.toContain("FETCH");
        expect(docsExamined).toBe(0);
      },
    );

    it.each(
      granularities.flatMap((params) =>
        pipelineNames.map((pipelineName) => ({
          params,
          granularity: params.granularity,
          pipelineName,
        })),
      ),
    )(
      "never scans the collection for one person per $granularity ($pipelineName)",
      async ({ params, pipelineName }) => {
        const pipelines = buildPrStatsPipelines(params, me);

        const { stages } = await explain(pipelines[pipelineName]);

        expect(stages).toContain("IXSCAN");
        expect(stages).not.toContain("COLLSCAN");
      },
    );
  });
});
