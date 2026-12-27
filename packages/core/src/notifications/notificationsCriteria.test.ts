import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Notification } from "../mongo.ts";
import type { TestMongoStores } from "../tests/testMongoStores.ts";
import { createTestMongoStores } from "../tests/testMongoStores.ts";
import type { AccountFeed } from "./notificationsCriteria.ts";
import { buildNotificationsCriteria } from "./notificationsCriteria.ts";

const userId = 42;
const silentTeamId = 7;
const audibleTeamId = 8;

const feed: AccountFeed = {
  accountId: 1,
  hiddenCategories: [],
  silentTeamIds: [silentTeamId],
};

describe("buildNotificationsCriteria", () => {
  let stores: TestMongoStores;

  const insert = (
    _id: string,
    overrides: Partial<Notification> = {},
  ): Promise<Notification> =>
    stores.notifications.insertOne({
      _id,
      type: "review-requested",
      category: "pr-review",
      account: { id: 1, login: "reviewflow", type: "Organization" },
      repo: { id: 2, name: "api" },
      pr: { number: 3, title: "feat: ship it" },
      recipient: { id: userId, login: "jane" },
      teamIds: [],
      status: "todo",
      notifiedAt: new Date(),
      ...overrides,
    });

  const listIds = async (
    ...args: Parameters<typeof buildNotificationsCriteria>
  ): Promise<string[]> => {
    const found = await stores.notifications.findAll(
      buildNotificationsCriteria(...args),
      { _id: 1 },
    );
    return found.map(({ _id }) => _id);
  };

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    await stores.notifications.deleteMany({});
  });

  it("lists what is left to do, or everything, of the user alone", async () => {
    await insert("done", { status: "done", doneAt: new Date() });
    await insert("other-account", {
      account: { id: 9, login: "other", type: "Organization" },
    });
    await insert("other-user", { recipient: { id: 43, login: "bob" } });
    await insert("todo");

    expect(await listIds(userId, "todo", [feed])).toEqual(["todo"]);
    expect(await listIds(userId, "all", [feed])).toEqual(["done", "todo"]);
    expect(await listIds(userId, "all", [])).toEqual([]);
  });

  it("leaves out a hidden category", async () => {
    await insert("review");

    expect(
      await listIds(userId, "todo", [
        { ...feed, hiddenCategories: ["pr-review"] },
      ]),
    ).toEqual([]);
  });

  it("leaves out a request for silenced teams only", async () => {
    await insert("audible-team", { teamIds: [silentTeamId, audibleTeamId] });
    await insert("by-name");
    await insert("silent-team", { teamIds: [silentTeamId] });

    expect(await listIds(userId, "todo", [feed])).toEqual([
      "audible-team",
      "by-name",
    ]);
  });

  it("lists one type of request", async () => {
    await insert("audible-team", { teamIds: [audibleTeamId] });
    await insert("by-name");
    await insert("silent-team", { teamIds: [silentTeamId] });

    expect(await listIds(userId, "todo", [feed], "review")).toEqual([
      "by-name",
    ]);
    expect(await listIds(userId, "todo", [feed], "team-review")).toEqual([
      "audible-team",
    ]);
  });

  it("matches the same documents in a live subscription", async () => {
    const received: string[] = [];
    const subscription = stores.notifications
      .createQueryCollection({
        criteria: buildNotificationsCriteria(userId, "todo", [feed]),
        sort: { notifiedAt: -1 },
      })
      .fetchAndSubscribe((error, changes) => {
        if (error) throw error;
        for (const change of changes) {
          if (change.type === "inserted") {
            received.push(
              ...(change.result as Notification[]).map(({ _id }) => _id),
            );
          }
        }
      });
    await subscription;

    await insert("silent-team", { teamIds: [silentTeamId] });
    await insert("audible-team", { teamIds: [silentTeamId, audibleTeamId] });
    await insert("by-name");

    await expect.poll(() => received).toEqual(["audible-team", "by-name"]);
    subscription.stop();
  });
});
