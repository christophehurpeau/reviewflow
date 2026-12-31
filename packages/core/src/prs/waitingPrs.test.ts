import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import type { FindWaitingPrsOptions } from "./waitingPrs.ts";
import { findWaitingPrs, readWaitingPrs } from "./waitingPrs.ts";

const org = 1;
const api = 10;
const alice = 42;
const bob = 43;

const waiting = {
  account: { id: org },
  repo: { id: api },
  creator: { id: alice, type: "User" },
  isClosed: false,
  isDraft: false,
  reviewState: "requested",
};

describe("findWaitingPrs", () => {
  let stores: TestMongoStores;

  const insertPr = (number: number, readyAt: string, fields: object = {}) =>
    stores.db
      .collection<{ _id: string; [key: string]: unknown }>("prs")
      .insertOne({
        _id: `pr-${number}`,
        ...waiting,
        pr: { number },
        flowDates: { readyAt: new Date(readyAt) },
        ...fields,
      });

  const findNumbers = async (
    options: Partial<FindWaitingPrsOptions> = {},
  ): Promise<number[]> => {
    const prs = await findWaitingPrs({
      mongoStores: stores,
      params: { includeBots: false },
      scope: { accountIds: [org] },
      ...options,
    });
    return prs.map(({ _id }) => Number(_id.slice("pr-".length)));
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

  it("finds only what tells who may read them", async () => {
    await insertPr(1, "2026-12-08T09:00:00Z", {
      account: { id: org, login: "reviewflow", type: "Organization" },
      repo: { id: api, name: "api", emoji: "" },
      checks: ["large"],
    });

    const prs = await findWaitingPrs({
      mongoStores: stores,
      params: { includeBots: false },
      scope: { accountIds: [org] },
    });

    expect(prs).toEqual([
      {
        _id: "pr-1",
        account: { id: org, login: "reviewflow" },
        repo: { id: api, name: "api" },
      },
    ]);
  });

  it("reads the whole of some, in the order asked", async () => {
    await insertPr(1, "2026-12-08T09:00:00Z");
    await insertPr(2, "2026-12-01T09:00:00Z");
    await insertPr(3, "2026-12-02T09:00:00Z");

    const prs = await readWaitingPrs(stores, ["pr-2", "pr-gone", "pr-1"]);

    expect(prs.map(({ pr }) => pr.number)).toEqual([2, 1]);
  });

  it("finds the longest waiting first", async () => {
    await insertPr(1, "2026-12-08T09:00:00Z");
    await insertPr(2, "2026-12-01T09:00:00Z");

    expect(await findNumbers()).toEqual([2, 1]);
  });

  it.each([
    ["closed", { isClosed: true }],
    ["a draft", { isDraft: true }],
    ["approved without a review by a person", { reviewState: "approved" }],
    [
      "reviewed",
      {
        flowDates: {
          readyAt: new Date("2026-12-08T09:00:00Z"),
          firstReviewedAt: new Date("2026-12-08T10:00:00Z"),
        },
      },
    ],
    ["not known to be ready", { flowDates: { readyAt: null } }],
    ["of a bot", { creator: { id: 90, type: "Bot" } }],
    ["of another account", { account: { id: 2 } }],
  ])("leaves out one %s", async (name, fields) => {
    await insertPr(1, "2026-12-08T09:00:00Z", fields);

    expect(await findNumbers()).toEqual([]);
  });

  it("finds one whose first review is stored as null", async () => {
    const readyAt = new Date("2026-12-08T09:00:00Z");
    await insertPr(1, "2026-12-08T09:00:00Z", {
      flowDates: { readyAt, firstReviewedAt: null },
    });

    expect(await findNumbers()).toEqual([1]);
  });

  it("keeps to the authors and the repositories asked for", async () => {
    await insertPr(1, "2026-12-08T09:00:00Z");
    await insertPr(2, "2026-12-08T10:00:00Z", {
      creator: { id: bob, type: "User" },
    });
    await insertPr(3, "2026-12-08T11:00:00Z", { repo: { id: 11 } });

    expect(
      await findNumbers({ scope: { accountIds: [org], creatorIds: [bob] } }),
    ).toEqual([2]);
    expect(
      await findNumbers({ params: { includeBots: false, repoIds: [11] } }),
    ).toEqual([3]);
  });
});
