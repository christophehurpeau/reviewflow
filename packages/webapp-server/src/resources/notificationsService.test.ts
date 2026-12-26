import { describe, expect, it, vi } from "vitest";
import type { MongoStores, Notification } from "@reviewflow/core";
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
      findAll: () =>
        Promise.resolve([
          { org: { id: 1, login: "acme" }, user: { id: 42 }, teams: [] },
        ]),
    },
    orgs: { findAll: () => Promise.resolve([{ _id: 1, status: "active" }]) },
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
  filter: "all" | "todo" = "todo",
): Promise<QueryOptions> => {
  const query = await createNotificationsService(
    { mongoStores },
    { watch: () => () => {} },
  ).queries.queryMyNotifications({ filter }, createUser());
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

  it("sends neither the slack message nor the ids to the webapp", async () => {
    const { transformer } = await readQueryOptions(createStores(), "all");

    expect(
      transformer({
        _id: "id",
        account: { id: 1, login: "acme" },
        repo: { id: 2, name: "api" },
        pr: { id: "pr-id", number: 3, title: "feat: ship it" },
        recipient: { id: 42, login: "jane" },
        requestedBy: { id: 1, login: "frank" },
        teamIds: [7],
        status: "todo",
        notifiedAt: new Date(0),
        slack: { channel: "D1", ts: "1", message: { text: "secret" } },
      } as unknown as Notification),
    ).toEqual({
      _id: "id",
      status: "todo",
      orgLogin: "acme",
      repoName: "api",
      number: 3,
      title: "feat: ship it",
      url: "https://github.com/acme/api/pull/3",
      prId: "pr-id",
      requestedByLogin: "frank",
      isTeamRequest: true,
      notifiedAt: new Date(0),
      doneReason: null,
    });
  });
});
