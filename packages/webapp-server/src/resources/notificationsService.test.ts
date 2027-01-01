import { describe, expect, it, vi } from "vitest";
import type { MongoStores, Notification } from "@reviewflow/core";
import type { QueryMyNotificationsParams } from "@reviewflow/modules";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createNotificationsService } from "./notificationsService.ts";

const createUser = (): AuthenticatedWsUser => ({
  id: 42,
  login: "jane",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
});

/** the user is a member of org 1, whose default hides the reviews */
const createStores = (feedSettings?: Record<string, boolean>) => {
  const createQueryCollection = vi.fn(() => ({
    fetch: () => Promise.resolve([]),
  }));
  const mongoStores = {
    orgMembers: {
      findOne: (criteria: Record<string, number>) =>
        Promise.resolve(
          criteria["org.id"] === 1
            ? {
                org: { id: 1, login: "reviewflow" },
                user: { id: 42 },
                teams: [],
              }
            : undefined,
        ),
      findAll: () =>
        Promise.resolve([
          { org: { id: 1, login: "reviewflow" }, user: { id: 42 }, teams: [] },
        ]),
    },
    orgs: {
      findAll: () => Promise.resolve([{ _id: 1, status: "active" }]),
      findByKey: () => Promise.resolve({ _id: 1, status: "active" }),
    },
    accountOptions: {
      findAll: () =>
        Promise.resolve([
          { _id: 1, options: { defaultDmSettings: { "pr-review": false } } },
        ]),
    },
    userDmSettings: {
      findAll: () =>
        Promise.resolve(
          feedSettings
            ? [{ orgId: 1, userId: 42, feedSettings, feedSilentTeamIds: [7] }]
            : [],
        ),
    },
    notifications: { createQueryCollection },
  };
  return {
    mongoStores: mongoStores as unknown as MongoStores,
    createQueryCollection,
  };
};

interface QueryOptions {
  criteria: Record<string, any>;
  transformer: (notification: Notification) => unknown;
}

const readQueryOptions = async (
  { mongoStores, createQueryCollection }: ReturnType<typeof createStores>,
  params: QueryMyNotificationsParams = { filter: "todo" },
): Promise<QueryOptions> => {
  const query = await createNotificationsService(
    { mongoStores },
    { watch: () => () => {} },
  ).queries.queryMyNotifications(params, createUser());
  await query.fetch((result: unknown) => result);
  return (
    createQueryCollection.mock.calls as unknown as [[QueryOptions]]
  )[0][0];
};

const orgCriteria = ({ criteria }: QueryOptions) =>
  criteria.$or.find(
    (clause: Record<string, unknown>) => clause["account.id"] === 1,
  );

describe("queryMyNotifications", () => {
  it("rejects an unauthenticated caller", async () => {
    const { mongoStores } = createStores();

    await expect(
      createNotificationsService(
        { mongoStores },
        { watch: () => () => {} },
      ).queries.queryMyNotifications({ filter: "todo" }, undefined),
    ).rejects.toThrow("Not authenticated");
  });

  it("follows the defaults of the account until the user chooses", async () => {
    const options = await readQueryOptions(createStores());

    expect(options.criteria).toMatchObject({
      "recipient.id": 42,
      status: "todo",
    });
    expect(orgCriteria(options).category.$nin).toContain("pr-review");
  });

  it("follows what the user chose for the feed", async () => {
    const options = await readQueryOptions(createStores({ "pr-review": true }));

    expect(orgCriteria(options).category.$nin).not.toContain("pr-review");
    expect(orgCriteria(options).$or).toContainEqual({
      teamIds: { $elemMatch: { $nin: [7] } },
    });
  });

  it("spans every account of the user until one is selected", async () => {
    const every = await readQueryOptions(createStores());
    const selected = await readQueryOptions(createStores(), {
      filter: "todo",
      accountId: 1,
    });

    const accountIds = ({ criteria }: QueryOptions) =>
      criteria.$or.map(
        (clause: Record<string, unknown>) => clause["account.id"],
      );
    expect(accountIds(every)).toEqual([42, 1]);
    expect(accountIds(selected)).toEqual([1]);
  });

  it("refuses an account the user is not a member of", async () => {
    await expect(
      readQueryOptions(createStores(), { filter: "todo", accountId: 9 }),
    ).rejects.toThrow("You are not a member of this organization");
  });

  it("reads the feed again only for the settings of the user", async () => {
    const { mongoStores } = createStores();
    type Listener = Parameters<MongoStores["userDmSettings"]["subscribe"]>[0];
    let listener: Listener | undefined;
    const findSettings = vi.fn(() => Promise.resolve([]));
    Object.assign(mongoStores, {
      userDmSettings: {
        findAll: findSettings,
        subscribe: (callback: Listener) => {
          listener = callback;
          return () => {};
        },
      },
      notifications: {
        createQueryCollection: () => ({
          fetchAndSubscribe: () => ({
            stop: () => {},
            cancel: () => {},
            then: (onFulfilled: () => unknown) =>
              Promise.resolve().then(onFulfilled),
          }),
        }),
      },
    });
    const query = await createNotificationsService(
      { mongoStores },
      { watch: () => () => {} },
    ).queries.queryMyNotifications({ filter: "todo" }, createUser());
    const subscription = query.fetchAndSubscribe(() => {});
    await subscription;
    const readsBefore = findSettings.mock.calls.length;

    listener!({ type: "inserted", next: [{ userId: 43 }] } as any);
    listener!({ type: "changed", keys: ["1_142"], next: [] } as any);
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(findSettings).toHaveBeenCalledTimes(readsBefore);

    listener!({ type: "changed", keys: ["1_42"], next: [] } as any);
    await vi.waitFor(() => {
      expect(findSettings.mock.calls.length).toBeGreaterThan(readsBefore);
    });
    subscription.stop();
  });

  it("narrows to a type", async () => {
    const options = await readQueryOptions(createStores(), {
      filter: "todo",
      type: "review",
    });

    expect(orgCriteria(options).$or).toEqual([{ teamIds: { $size: 0 } }]);
  });

  it("sends neither the slack message nor the ids to the webapp", async () => {
    const { transformer } = await readQueryOptions(createStores(), {
      filter: "all",
    });

    expect(
      transformer({
        _id: "id",
        account: { id: 1, login: "reviewflow" },
        repo: { id: 2, name: "api" },
        pr: { id: "pr-id", number: 3, title: "feat: ship it" },
        recipient: { id: 42, login: "jane" },
        requestedBy: { id: 1, login: "frank" },
        teamIds: [7],
        reviewProgress: "decided",
        status: "todo",
        notifiedAt: new Date(0),
        slack: { channel: "D1", ts: "1", message: { text: "secret" } },
      } as unknown as Notification),
    ).toEqual({
      _id: "id",
      status: "todo",
      orgLogin: "reviewflow",
      repoName: "api",
      number: 3,
      title: "feat: ship it",
      prId: "pr-id",
      requestedByLogin: "frank",
      isTeamRequest: true,
      notifiedAt: new Date(0),
      doneReason: null,
      viewerReviewProgress: "decided",
      viewerCanDecline: false,
    });
  });
});
