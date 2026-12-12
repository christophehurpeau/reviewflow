import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Org, User } from "@reviewflow/core";
import { syncOrg } from "../events/account-handlers/actions/syncOrg.ts";
import { syncUser } from "../events/account-handlers/actions/syncUser.ts";
import type { AppContext } from "./AppContext.ts";

vi.mock("../events/account-handlers/actions/syncOrg.ts", () => ({
  syncOrg: vi.fn(() => Promise.resolve({ _id: 1, login: "org" })),
}));
vi.mock("../events/account-handlers/actions/syncTeams.ts", () => ({
  syncTeamsAndTeamMembers: vi.fn(() => Promise.resolve()),
}));
vi.mock("../events/account-handlers/actions/syncUser.ts", () => ({
  syncUser: vi.fn(() => Promise.resolve({ _id: 2, login: "jane-doe" })),
}));

// the test setup loads the app, which already evaluated this module with the
// real syncs: only a fresh copy imports the mocks
vi.resetModules();
const { getOrCreateAccount } = await import("./getOrCreateAccount.ts");

const orgInfo = { id: 1, login: "org", type: "Organization" };
const userInfo = { id: 2, login: "jane-doe", type: "User" };
const github = { rest: {}, paginate: {} } as any;

const createAppContext = (
  org: Partial<Org> | undefined,
  user?: Partial<User>,
): AppContext =>
  ({
    mongoStores: {
      orgs: { findByKey: () => Promise.resolve(org) },
      users: { findByKey: () => Promise.resolve(user) },
    },
  }) as unknown as AppContext;

describe("getOrCreateAccount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("keeps an org synced with the installation of the event", async () => {
    const org = { _id: 1, login: "org", installationId: 5 };

    await expect(
      getOrCreateAccount(createAppContext(org), github, 5, orgInfo),
    ).resolves.toBe(org);
    expect(syncOrg).not.toHaveBeenCalled();
  });

  test("resyncs an org reinstalled under another installation id", async () => {
    const org = { _id: 1, login: "org", installationId: 5 };

    await getOrCreateAccount(createAppContext(org), github, 7, orgInfo);

    expect(syncOrg).toHaveBeenCalledWith(
      expect.anything(),
      github.rest,
      github.paginate,
      7,
      orgInfo,
    );
  });

  test.each(["suspended", "deleted"] as const)(
    "resyncs an org still marked %s",
    async (status) => {
      const org = { _id: 1, login: "org", installationId: 5, status };

      await getOrCreateAccount(createAppContext(org), github, 5, orgInfo);

      expect(syncOrg).toHaveBeenCalledOnce();
    },
  );

  test("resyncs a user reinstalled under another installation id", async () => {
    const user = { _id: 2, login: "jane-doe", installationId: 5 };

    await getOrCreateAccount(
      createAppContext(undefined, user),
      github,
      7,
      userInfo,
    );

    expect(syncUser).toHaveBeenCalledWith(
      expect.anything(),
      github.rest,
      7,
      userInfo,
    );
  });
});
