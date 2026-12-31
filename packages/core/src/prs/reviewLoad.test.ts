import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrStatsScope, ReviewLoad } from "@reviewflow/modules";
import { explainPrStatsPipeline } from "../tests/explainPrStatsPipeline.ts";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import type { PrStatsReadParams } from "./prStatsPipeline.ts";
import { buildReviewsMadePipeline, readReviewLoad } from "./reviewLoad.ts";

const org = 1;
const otherOrg = 2;
const api = 10;
const web = 11;
const alice = 42;
const bob = 43;
const carol = 44;
const dan = 45;
const erin = 46;
const machineUser = 80;
const renovate = 90;
const copilot = 91;

interface PrFixture {
  account?: number;
  repo?: number;
  author?: number;
  /** by reviewer, when they first reviewed */
  reviewed: Record<number, string>;
}

let nextPrNumber = 1;

const toPrDocument = ({
  account = org,
  repo = api,
  author = alice,
  reviewed,
}: PrFixture): Record<string, unknown> => {
  const number = nextPrNumber++;
  return {
    _id: `pr-${number}`,
    account: { id: account },
    repo: { id: repo },
    pr: { number },
    creator: { id: author, type: author === renovate ? "Bot" : "User" },
    reviews: {
      reviewed: Object.entries(reviewed).map(([id, firstSubmittedAt]) => ({
        id: Number(id),
        type: Number(id) === copilot ? "Bot" : "User",
        firstSubmittedAt: new Date(firstSubmittedAt),
      })),
    },
  };
};

const perWeek: PrStatsReadParams = {
  granularity: "week",
  from: new Date("2026-11-18T00:00:00Z"),
  includeBots: false,
};

describe("readReviewLoad on a real mongod", () => {
  let stores: TestMongoStores;

  const insertPrs = async (fixtures: PrFixture[]): Promise<void> => {
    await stores.db.collection("prs").insertMany(fixtures.map(toPrDocument));
  };

  const read = (
    statsScope: PrStatsScope,
    creatorIds?: number[],
    params: PrStatsReadParams = perWeek,
  ): Promise<ReviewLoad> =>
    readReviewLoad({
      mongoStores: stores,
      params,
      scope: { accountIds: [org], ...(creatorIds ? { creatorIds } : {}) },
      statsScope,
      viewerId: bob,
      botUserIds: [machineUser],
    });

  beforeAll(async () => {
    stores = await createTestMongoStores({ mongod: true });
  });

  beforeEach(async () => {
    await stores.db.collection("prs").deleteMany({});
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("counts a person once per pull request, on the day of the review", async () => {
    await insertPrs([
      { reviewed: { [bob]: "2026-12-08T09:00:00Z" } },
      {
        reviewed: {
          [bob]: "2026-12-09T09:00:00Z",
          [carol]: "2026-11-30T09:00:00Z",
        },
      },
    ]);

    expect(await read("account")).toEqual({
      scope: "account",
      reviews: 3,
      reviewers: 2,
      points: [
        { start: "2026-11-30", reviews: 1, reviewers: 1 },
        { start: "2026-12-07", reviews: 2, reviewers: 1 },
      ],
    });
  });

  it("leaves out the author, GitHub Apps and the bot accounts of the options", async () => {
    await insertPrs([
      {
        author: alice,
        reviewed: {
          [alice]: "2026-12-08T09:00:00Z",
          [copilot]: "2026-12-08T09:00:00Z",
          [machineUser]: "2026-12-08T09:00:00Z",
        },
      },
    ]);

    expect(await read("account")).toMatchObject({ reviews: 0, reviewers: 0 });
  });

  it("reads the whole first week, and nothing before it", async () => {
    await insertPrs([
      { reviewed: { [bob]: "2026-11-15T23:59:59Z" } },
      { reviewed: { [bob]: "2026-11-16T00:00:00Z" } },
      // another reviewer of the same pull request is in the range
      {
        reviewed: {
          [bob]: "2026-11-10T00:00:00Z",
          [carol]: "2026-11-17T00:00:00Z",
        },
      },
    ]);

    const { points } = await read("account");
    expect(points).toEqual([{ start: "2026-11-16", reviews: 2, reviewers: 2 }]);
  });

  it("counts per day", async () => {
    await insertPrs([
      { reviewed: { [bob]: "2026-12-08T23:59:59Z" } },
      { reviewed: { [bob]: "2026-12-09T00:00:00Z" } },
    ]);

    const { points } = await read("account", undefined, {
      ...perWeek,
      granularity: "day",
    });
    expect(points).toEqual([
      { start: "2026-12-08", reviews: 1, reviewers: 1 },
      { start: "2026-12-09", reviews: 1, reviewers: 1 },
    ]);
  });

  it("sets the reviews the user made against those they received", async () => {
    await insertPrs([
      {
        author: alice,
        reviewed: {
          [bob]: "2026-12-08T09:00:00Z",
          [carol]: "2026-12-08T09:00:00Z",
        },
      },
      {
        author: bob,
        reviewed: {
          [bob]: "2026-12-08T09:00:00Z",
          [carol]: "2026-12-08T09:00:00Z",
          [alice]: "2026-12-08T09:00:00Z",
        },
      },
    ]);

    expect(await read("me", [bob])).toEqual({
      scope: "me",
      reviews: 1,
      reviewers: 1,
      received: 2,
      points: [{ start: "2026-12-07", reviews: 1, reviewers: 1 }],
    });
  });

  it("counts what a team reviews, and how much of it is for others", async () => {
    await insertPrs([
      { author: alice, reviewed: { [bob]: "2026-12-08T09:00:00Z" } },
      {
        author: dan,
        reviewed: {
          [bob]: "2026-12-08T09:00:00Z",
          [erin]: "2026-12-08T09:00:00Z",
        },
      },
    ]);

    expect(await read("team", [alice, bob, carol])).toMatchObject({
      reviews: 2,
      reviewers: 1,
      members: 3,
      outsideTeam: 1,
    });
  });

  it("shows the spread without naming anyone, but which part is the user's", async () => {
    const at = "2026-12-08T09:00:00Z";
    await insertPrs([
      { author: alice, reviewed: { [carol]: at, [bob]: at, [dan]: at } },
      { author: alice, reviewed: { [carol]: at, [bob]: at, [erin]: at } },
      { author: alice, reviewed: { [carol]: at } },
    ]);

    const load = await read("account");

    expect(load.spread).toEqual({ counts: [3, 2, 1, 1], viewerIndex: 1 });
    expect(JSON.stringify(load)).not.toMatch(
      new RegExp(`\\b(${[bob, carol, dan, erin].join("|")})\\b`),
    );
  });

  it("does not show the spread of too few reviewers", async () => {
    const at = "2026-12-08T09:00:00Z";
    await insertPrs([
      { author: alice, reviewed: { [carol]: at, [bob]: at, [dan]: at } },
    ]);

    expect(await read("account")).not.toHaveProperty("spread");
  });

  it("keeps to the accounts, the repositories and the bots asked for", async () => {
    const reviewed = { [bob]: "2026-12-08T09:00:00Z" };
    await insertPrs([
      { repo: api, reviewed },
      { repo: web, reviewed },
      { author: renovate, reviewed },
      { account: otherOrg, reviewed },
    ]);

    const countReviews = async (
      params: Partial<PrStatsReadParams> = {},
    ): Promise<number> => {
      const { reviews } = await read("account", undefined, {
        ...perWeek,
        ...params,
      });
      return reviews;
    };
    expect(await countReviews()).toBe(2);
    expect(await countReviews({ repoIds: [web] })).toBe(1);
    expect(await countReviews({ includeBots: true })).toBe(3);
  });

  it("reads nothing for a team without member", async () => {
    expect(await read("team", [])).toEqual({
      scope: "team",
      reviews: 0,
      reviewers: 0,
      members: 0,
      outsideTeam: 0,
      points: [],
    });
  });

  it("only fetches the pull requests reviewed in the range", async () => {
    await insertPrs(
      Array.from({ length: 300 }, (_, index) => ({
        reviewed: {
          [bob]:
            index % 10 === 0 ? "2026-12-08T09:00:00Z" : "2026-01-08T09:00:00Z",
        },
      })),
    );

    const { stages, docsExamined } = await explainPrStatsPipeline(
      stores,
      buildReviewsMadePipeline({
        params: perWeek,
        accountIds: [org],
        botUserIds: [],
      }),
    );

    expect(stages).toContain("IXSCAN");
    expect(docsExamined).toBe(30);
  });
});
