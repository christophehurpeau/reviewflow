import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoInit from "./mongo.ts";
import { legacyCycleTimesIndexName } from "./prs/prStatsIndexes.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

describe("mongo stores on a real mongod", () => {
  let stores: TestMongoStores;

  beforeAll(async () => {
    stores = await createTestMongoStores({ mongod: true });
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("inserts, partially updates and reads back an org", async () => {
    const inserted = await stores.orgs.insertOne({
      _id: 1,
      login: "reviewflow",
      config: {},
      status: "active",
    });
    expect(inserted.login).toBe("reviewflow");

    await stores.orgs.partialUpdateOne(inserted, {
      $set: { status: "suspended" },
    });

    const found = await stores.orgs.findByKey(1);
    expect(found).toMatchObject({ login: "reviewflow", status: "suspended" });
  });

  it("creates the slackSentMessages index on a database without collections", async () => {
    const indexes = await stores.db.collection("slackSentMessages").indexes();
    expect(indexes.map(({ name }) => name)).toContain(
      "account.id_1_account.type_1_type_1_typeId_1_messageId_1",
    );
  });

  it("indexes prs on account id, repo id and head branch", async () => {
    const indexes = await stores.db.collection("prs").indexes();
    expect(indexes.map(({ name }) => name)).toContain(
      "account.id_1_repo.id_1_headRef_1",
    );
  });

  it("indexes prs on account id, repo id and base branch", async () => {
    const indexes = await stores.db.collection("prs").indexes();
    expect(indexes.map(({ name }) => name)).toContain(
      "account.id_1_repo.id_1_baseRef_1",
    );
  });

  it("indexes prs for the stats by ending week and by opening week", async () => {
    const indexes = await stores.db.collection("prs").indexes();
    expect(indexes.map(({ key }) => Object.keys(key))).toEqual(
      expect.arrayContaining([
        [
          "account.id",
          "statsEndedWeek",
          "repo.id",
          "creator.id",
          "creator.type",
          "isMerged",
          "flowDates.closedAt",
        ],
        [
          "account.id",
          "statsOpenedWeek",
          "repo.id",
          "creator.id",
          "creator.type",
          "isClosed",
          "isMerged",
          "flowDates.createdAt",
        ],
      ]),
    );
  });

  it("drops at startup the index the merged facts one replaces, once", async () => {
    const prs = stores.db.collection("prs");
    await prs.createIndex(
      { "account.id": 1 },
      { name: legacyCycleTimesIndexName },
    );

    // the second start finds it gone
    for (let start = 0; start < 2; start++) {
      const restarted = mongoInit();
      await restarted.ready;
      await restarted.connection.close();
    }

    expect(await prs.indexExists(legacyCycleTimesIndexName)).toBe(false);
  });

  it("removes at startup the prs without activity for more than 400 days", async () => {
    const daysAgo = (days: number): Date =>
      new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const prs = stores.db.collection<{
      _id: string;
      pr: { number: number };
      updated: Date;
    }>("prs");
    await prs.insertMany([
      { _id: "kept", pr: { number: 1 }, updated: daysAgo(399) },
      { _id: "removed", pr: { number: 2 }, updated: daysAgo(401) },
    ]);

    // `createTestMongoStores` left the environment on this database
    const restarted = mongoInit();
    await restarted.ready;
    await restarted.connection.close();

    expect(await prs.distinct("_id")).toEqual(["kept"]);
    await prs.deleteMany({});
  });

  // index created by `init`
  it("enforces the unique index on org login", async () => {
    await expect(
      stores.orgs.insertOne({
        _id: 2,
        login: "reviewflow",
        config: {},
        status: "active",
      }),
    ).rejects.toThrow();
  });

  it("indexes personal tokens on their hash and on their owner", async () => {
    const indexes = await stores.db.collection("personalTokens").indexes();
    expect(indexes.map(({ name }) => name)).toEqual(
      expect.arrayContaining(["hash_1", "userId_1_created_-1"]),
    );
  });

  it("expires auth sessions on their expiresAt and indexes them on their owner", async () => {
    const indexes = await stores.db.collection("authSessions").indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "expiresAt_1", expireAfterSeconds: 0 }),
        expect.objectContaining({ name: "userId_1" }),
      ]),
    );
  });

  it("rejects a second personal token with the same hash", async () => {
    const token = {
      userId: 42,
      userLogin: "christophehurpeau",
      name: "vigie",
      hash: "abc",
      prefix: "rfp_abcd",
    };
    await stores.personalTokens.insertOne({ ...token });

    await expect(
      stores.personalTokens.insertOne({ ...token, name: "other" }),
    ).rejects.toThrow();
  });
});
