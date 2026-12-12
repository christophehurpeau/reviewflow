import { describe, expect, test, vi } from "vitest";
import type { Config, OrgMember } from "@reviewflow/core";
import { defaultConfig } from "@reviewflow/core";
import type { AppContext } from "./AppContext.ts";
import {
  getExistingAccountContext,
  obtainAccountContext,
} from "./accountContext.ts";

const storedOrgLogins = new Map<number, string>();

const findOrg = vi.fn((id: number) =>
  Promise.resolve({
    _id: id,
    login: storedOrgLogins.get(id) ?? "org",
    installationId: 1,
  }),
);

const findOrgMembers = vi.fn((_query: unknown): Promise<OrgMember[]> =>
  Promise.resolve([]),
);

const updateOrg = vi.fn((_id: number, _update: unknown) => Promise.resolve());

const appContext = {
  mongoStores: {
    orgs: {
      findByKey: findOrg,
      findOne: () => Promise.resolve(undefined),
      partialUpdateByKey: updateOrg,
    },
    ...Object.fromEntries(
      ["repositories", "labels", "prs", "slackSentMessages", "orgTeams"].map(
        (name) => [
          name,
          {
            findAll: () => Promise.resolve([]),
            partialUpdateMany: () => Promise.resolve(),
          },
        ],
      ),
    ),
    orgMembers: {
      findAll: findOrgMembers,
      partialUpdateMany: () => Promise.resolve(),
    },
  },
} as unknown as AppContext;

const context = {
  payload: {},
  log: { info: vi.fn() },
} as any;

const obtain = (id: number, login: string) => {
  if (!storedOrgLogins.has(id)) storedOrgLogins.set(id, login);
  return obtainAccountContext(appContext, context, defaultConfig, {
    id,
    login,
    type: "Organization",
  });
};

describe("obtainAccountContext", () => {
  test("does not reuse the context of another account that held the same login", async () => {
    const previousOwner = await obtain(1001, "freed-login");
    const newOwner = await obtain(1002, "freed-login");

    expect(newOwner).not.toBe(previousOwner);
    expect(newOwner.accountEmbed).toEqual({
      id: 1002,
      login: "freed-login",
      type: "Organization",
    });
    expect(previousOwner.accountEmbed.id).toBe(1001);
  });

  test("keeps the context of a renamed account and updates its login", async () => {
    const beforeRename = await obtain(2001, "old-login");
    const afterRename = await obtain(2001, "new-login");

    expect(afterRename).toBe(beforeRename);
    expect(afterRename.accountEmbed.login).toBe("new-login");
    expect(updateOrg).toHaveBeenLastCalledWith(2001, {
      $set: { login: "new-login" },
    });
  });

  test("retries after a failed init instead of caching the rejection", async () => {
    findOrg.mockRejectedValueOnce(new Error("mongo"));

    await expect(obtain(3001, "flaky")).rejects.toThrow("mongo");
    await expect(obtain(3001, "flaky")).resolves.toMatchObject({
      accountEmbed: { id: 3001 },
    });
  });
});

describe("getExistingAccountContext", () => {
  test("looks the context up by account id, whatever the login", async () => {
    const accountContext = await obtain(4001, "stored-login");

    await expect(
      getExistingAccountContext({ id: 4001, login: "other-login" }),
    ).resolves.toBe(accountContext);
    expect(
      getExistingAccountContext({ id: 4002, login: "stored-login" }),
    ).toBeNull();
  });
});

describe("getTeamsForUser", () => {
  const config = {
    ...defaultConfig,
    teams: { devs: { githubTeamName: "Devs" } },
  } as unknown as Config;

  const orgMember = (id: number, login: string): OrgMember => ({
    _id: `5001_${id}`,
    created: new Date(0),
    updated: new Date(0),
    org: { id: 5001, login: "org" },
    user: { id, login },
    teams: [{ id: 1, name: "Devs", slug: "devs" }],
  });

  test("drops the teams of a member removed from the org", async () => {
    findOrgMembers.mockResolvedValueOnce([orgMember(10, "dev")]);
    const accountContext = await obtainAccountContext(
      appContext,
      context,
      config,
      { id: 5001, login: "org", type: "Organization" },
    );
    expect(accountContext.getTeamsForUser(10)).toEqual(["devs"]);

    findOrgMembers.mockResolvedValueOnce([]);
    await accountContext.updateGithubTeamMembers();

    expect(accountContext.getTeamsForUser(10)).toEqual([]);
  });

  test("keeps the teams of a renamed member, found by user id", async () => {
    findOrgMembers.mockResolvedValueOnce([orgMember(10, "old-login")]);
    const accountContext = await obtainAccountContext(
      appContext,
      context,
      config,
      { id: 5002, login: "org", type: "Organization" },
    );

    findOrgMembers.mockResolvedValueOnce([orgMember(10, "new-login")]);
    await accountContext.updateGithubTeamMembers();

    expect(accountContext.getTeamsForUser(10)).toEqual(["devs"]);
  });

  test("gives no team to a user outside the org", async () => {
    findOrgMembers.mockResolvedValueOnce([orgMember(10, "dev")]);
    const accountContext = await obtainAccountContext(
      appContext,
      context,
      config,
      { id: 5003, login: "org", type: "Organization" },
    );

    expect(accountContext.getTeamsForUser(11)).toEqual([]);
  });
});
