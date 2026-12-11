import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { resolveMergeBy } from "./mergeBy.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";

const orgId = 10;
const userId = 20;
const org = { id: orgId, type: "Organization" as const };
const personalAccount = { id: 30, type: "User" as const };

describe("resolveMergeBy", () => {
  let stores: TestMongoStores;

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    await Promise.all([
      stores.orgs.deleteMany({}),
      stores.users.deleteMany({}),
      stores.orgMembers.deleteMany({}),
    ]);
    await Promise.all([
      stores.orgs.upsertOne({ _id: orgId, login: "org" }),
      stores.users.upsertOne({ _id: userId, login: "user", type: "User" }),
      stores.orgMembers.upsertOne({
        _id: `${orgId}_${userId}`,
        org: { id: orgId, login: "org" },
        user: { id: userId, login: "user" },
        teams: [],
      }),
    ]);
  });

  it("is undefined when nothing is chosen, on an org without config", async () => {
    await expect(
      resolveMergeBy(stores, { account: org, userId }),
    ).resolves.toBeUndefined();
  });

  it("falls back to the org default", async () => {
    await stores.orgs.partialUpdateByKey(orgId, {
      $set: { "config.mergeBy": "self" },
    });

    await expect(
      resolveMergeBy(stores, { account: org, userId }),
    ).resolves.toBe("self");
  });

  it("prefers the user's own choice over the org default", async () => {
    await stores.orgs.partialUpdateByKey(orgId, {
      $set: { "config.mergeBy": "self" },
    });
    await stores.users.partialUpdateByKey(userId, {
      $set: { mergeBy: "reviewflow" },
    });

    await expect(
      resolveMergeBy(stores, { account: org, userId }),
    ).resolves.toBe("reviewflow");
  });

  it("prefers the member's choice in the org over the user's own", async () => {
    await stores.users.partialUpdateByKey(userId, {
      $set: { mergeBy: "reviewflow" },
    });
    await stores.orgMembers.partialUpdateMany(
      { "org.id": orgId, "user.id": userId },
      { $set: { mergeBy: "self" } },
    );

    await expect(
      resolveMergeBy(stores, { account: org, userId }),
    ).resolves.toBe("self");
  });

  it("applies the org default to a requester who is not a member", async () => {
    await stores.orgs.partialUpdateByKey(orgId, {
      $set: { "config.mergeBy": "self" },
    });

    await expect(
      resolveMergeBy(stores, { account: org, userId: 99 }),
    ).resolves.toBe("self");
  });

  it("reads the user's own choice on a personal account", async () => {
    await stores.users.partialUpdateByKey(userId, {
      $set: { mergeBy: "self" },
    });

    await expect(
      resolveMergeBy(stores, { account: personalAccount, userId }),
    ).resolves.toBe("self");
  });
});
