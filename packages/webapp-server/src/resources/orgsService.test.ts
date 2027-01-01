import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores, Org } from "@reviewflow/core";
import type { Query } from "liwi-store";
import { callBotApiForJson } from "../botApi.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { createOrgsService } from "./orgsService.ts";

const scopes: MembershipScopes = { watch: () => () => {} };

vi.mock("../botApi.ts", () => ({
  callBotApi: vi.fn(),
  callBotApiForJson: vi.fn(),
}));

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "christophehurpeau",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
};

const buildOrg = (
  config: Org["config"] | undefined,
  paidEnabled = false,
): Org =>
  ({
    _id: 1,
    login: "reviewflow",
    status: "active",
    config,
    paidFeatures: paidEnabled ? { enabled: true } : undefined,
  }) as unknown as Org;

interface Stores {
  mongoStores: MongoStores;
  partialUpdateByKey: ReturnType<typeof vi.fn>;
  partialUpdateOrgMemberByKey: ReturnType<typeof vi.fn>;
  createQuerySingleItem: ReturnType<typeof vi.fn>;
  createQueryCollection: ReturnType<typeof vi.fn>;
}

const fakeQuery = () => ({ fetch: () => Promise.resolve() });

/** a scoped query creates its inner query on its first fetch */
const fetchQuery = async (
  query: Query<any, any> | Promise<Query<any, any>>,
): Promise<void> => {
  const resolved = await query;
  await resolved.fetch(() => undefined);
};

/** the user is a member of org 1, and of nothing else */
const createStores = (isPaidEnabled = true): Stores => {
  const partialUpdateByKey = vi.fn(() => Promise.resolve());
  const partialUpdateOrgMemberByKey = vi.fn(() => Promise.resolve());
  const createQuerySingleItem = vi.fn(fakeQuery);
  const createQueryCollection = vi.fn(fakeQuery);

  const mongoStores: any = {
    accountOptions: {
      findAll: () => Promise.resolve([]),
      findByKey: () => Promise.resolve(undefined),
    },
    orgMembers: {
      findAll: () =>
        Promise.resolve([
          { org: { id: 1, login: "reviewflow" }, user: { id: 42 } },
        ]),
      findOne: ({ "org.id": orgId }: Record<string, number>) =>
        Promise.resolve(
          orgId === 1
            ? {
                _id: "1_42",
                org: { id: 1, login: "reviewflow" },
                user: { id: 42 },
                teams: [{ id: 5, name: "core", slug: "core" }],
              }
            : null,
        ),
      partialUpdateByKey: partialUpdateOrgMemberByKey,
    },
    orgs: {
      partialUpdateByKey,
      createQuerySingleItem,
      createQueryCollection,
      findByKey: () => Promise.resolve(buildOrg({}, isPaidEnabled)),
    },
  };

  return {
    mongoStores,
    partialUpdateByKey,
    partialUpdateOrgMemberByKey,
    createQuerySingleItem,
    createQueryCollection,
  };
};

const transformerOf = (
  createQuery: ReturnType<typeof vi.fn>,
): ((org: Org) => unknown) =>
  (createQuery.mock.calls[0] as [{ transformer: (org: Org) => unknown }])[0]
    .transformer;

beforeEach(() => {
  vi.mocked(callBotApiForJson).mockReset();
});

describe("setAllowPersonalTokens", () => {
  const setAllow = (mongoStores: MongoStores, orgId = 1) =>
    createOrgsService(
      { mongoStores },
      scopes,
    ).operations.setAllowPersonalTokens({ orgId, allow: true }, loggedInUser);

  it("lets an owner allow tokens, recording who did it", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });
    const { mongoStores, partialUpdateByKey } = createStores();

    await setAllow(mongoStores);

    expect(partialUpdateByKey).toHaveBeenCalledWith(1, {
      $set: {
        "config.allowPersonalTokens": true,
        "config.allowPersonalTokensChangedBy": {
          id: 42,
          login: "christophehurpeau",
          at: expect.any(Date),
        },
      },
    });
  });

  it("refuses to allow tokens on an org the admin did not enable", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });
    const { mongoStores, partialUpdateByKey } = createStores(false);

    await expect(setAllow(mongoStores)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });

  it("refuses a member who is not an owner", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "member" });
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(setAllow(mongoStores)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });

  it("refuses a user outside the org", async () => {
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(setAllow(mongoStores, 2)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });
});

describe("setMyOrgMergeBy", () => {
  const setMyOrgMergeBy = (
    mongoStores: MongoStores,
    mergeBy: unknown,
    orgId = 1,
  ) =>
    createOrgsService({ mongoStores }, scopes).operations.setMyOrgMergeBy(
      { orgId, mergeBy } as Parameters<
        ReturnType<typeof createOrgsService>["operations"]["setMyOrgMergeBy"]
      >[0],
      loggedInUser,
    );

  it("records the member's choice in the org", async () => {
    const { mongoStores, partialUpdateOrgMemberByKey } = createStores();

    await setMyOrgMergeBy(mongoStores, "self");

    expect(partialUpdateOrgMemberByKey).toHaveBeenCalledWith("1_42", {
      $set: { mergeBy: "self" },
    });
  });

  it("goes back to not chosen", async () => {
    const { mongoStores, partialUpdateOrgMemberByKey } = createStores();

    await setMyOrgMergeBy(mongoStores, null);

    expect(partialUpdateOrgMemberByKey).toHaveBeenCalledWith("1_42", {
      $unset: { mergeBy: true },
    });
  });

  it("refuses an unknown setting and a user outside the org", async () => {
    const { mongoStores, partialUpdateOrgMemberByKey } = createStores();

    await expect(setMyOrgMergeBy(mongoStores, "anyone")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(setMyOrgMergeBy(mongoStores, "self", 2)).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    expect(partialUpdateOrgMemberByKey).not.toHaveBeenCalled();
  });
});

describe("setOrgMergeBy", () => {
  const setOrgMergeBy = (mongoStores: MongoStores, mergeBy: "self" | null) =>
    createOrgsService({ mongoStores }, scopes).operations.setOrgMergeBy(
      { orgId: 1, mergeBy },
      loggedInUser,
    );

  it("lets an owner set the org default, recording who did it", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });
    const { mongoStores, partialUpdateByKey } = createStores();

    await setOrgMergeBy(mongoStores, "self");

    expect(partialUpdateByKey).toHaveBeenCalledWith(1, {
      $set: {
        "config.mergeBy": "self",
        "config.mergeByChangedBy": {
          id: 42,
          login: "christophehurpeau",
          at: expect.any(Date),
        },
      },
    });
  });

  it("lets an owner remove the org default", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });
    const { mongoStores, partialUpdateByKey } = createStores();

    await setOrgMergeBy(mongoStores, null);

    expect(partialUpdateByKey).toHaveBeenCalledWith(1, {
      $unset: { "config.mergeBy": true },
      $set: { "config.mergeByChangedBy": expect.objectContaining({ id: 42 }) },
    });
  });

  it("refuses a member who is not an owner", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "member" });
    const { mongoStores, partialUpdateByKey } = createStores();

    await expect(setOrgMergeBy(mongoStores, "self")).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(partialUpdateByKey).not.toHaveBeenCalled();
  });
});

describe("queryOrgMergeByPolicy", () => {
  it("reads an org without config as having no default", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "member" });
    const { mongoStores, createQuerySingleItem } = createStores();

    await fetchQuery(
      createOrgsService({ mongoStores }, scopes).queries.queryOrgMergeByPolicy(
        { orgId: 1 },
        loggedInUser,
      ),
    );

    const transformer = transformerOf(createQuerySingleItem);
    expect(transformer(buildOrg(undefined))).toEqual({
      _id: 1,
      mergeBy: undefined,
      viewerIsOwner: false,
    });
    expect(transformer(buildOrg({ mergeBy: "self" }))).toEqual({
      _id: 1,
      mergeBy: "self",
      viewerIsOwner: false,
    });
  });
});

describe("queryOrgPersonalTokensPolicy", () => {
  const query = (mongoStores: MongoStores) =>
    createOrgsService(
      { mongoStores },
      scopes,
    ).queries.queryOrgPersonalTokensPolicy({ orgId: 1 }, loggedInUser);

  it("tells an owner they can change the policy", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "admin" });
    const { mongoStores, createQuerySingleItem } = createStores();

    await fetchQuery(query(mongoStores));

    expect(createQuerySingleItem).toHaveBeenCalledWith(
      expect.objectContaining({ criteria: { _id: 1 } }),
    );
    expect(
      transformerOf(createQuerySingleItem)(
        buildOrg({ allowPersonalTokens: true }, true),
      ),
    ).toEqual({
      _id: 1,
      allowPersonalTokens: true,
      paidEnabled: true,
      viewerIsOwner: true,
    });
  });

  it("reads an org without config as not allowing tokens", async () => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role: "member" });
    const { mongoStores, createQuerySingleItem } = createStores();

    await fetchQuery(query(mongoStores));

    expect(transformerOf(createQuerySingleItem)(buildOrg(undefined))).toEqual({
      _id: 1,
      allowPersonalTokens: false,
      paidEnabled: false,
      viewerIsOwner: false,
    });
  });
});

describe("queryOrgSettings", () => {
  it("asks to sign in to slack again once the user token was revoked", async () => {
    const createQuerySingleItem = vi.fn(() => "query");
    const settingsStores = {
      accountOptions: { findByKey: () => Promise.resolve(undefined) },
      orgs: {
        findOne: () =>
          Promise.resolve({ _id: 1, login: "reviewflow", slackTeamId: "T1" }),
        findByKey: () => Promise.resolve({ _id: 1, login: "reviewflow" }),
      },
      slackTeams: {
        findByKey: () => Promise.resolve({ teamName: "reviewflow" }),
      },
      orgMembers: {
        findOne: () =>
          Promise.resolve({
            _id: "1_42",
            org: { id: 1, login: "reviewflow" },
            user: { id: 42 },
          }),
        createQuerySingleItem,
      },
    } as unknown as MongoStores;

    await createOrgsService(
      { mongoStores: settingsStores },
      scopes,
    ).queries.queryOrgSettings({ orgLogin: "reviewflow" }, loggedInUser);
    const transformer = transformerOf(createQuerySingleItem) as (
      orgMember: unknown,
    ) => { slack: unknown };
    const orgMember = (slack: Record<string, unknown>) => ({
      _id: "1_42",
      teams: [],
      slack: { id: "U1", teamId: "T1", ...slack },
    });

    expect(
      transformer(orgMember({ tokenRevokedAt: new Date() })).slack,
    ).toEqual({
      state: "token-revoked",
      teamName: "reviewflow",
      teamId: "T1",
      userId: "U1",
      usesDeprecatedCustomApp: false,
    });
    expect(transformer(orgMember({})).slack).toMatchObject({
      state: "linked",
    });
  });
});

describe("queryMyOrgs", () => {
  it("tells whether each org allows personal tokens", async () => {
    const { mongoStores, createQueryCollection } = createStores();

    await fetchQuery(
      createOrgsService({ mongoStores }, scopes).queries.queryMyOrgs(
        {},
        loggedInUser,
      ),
    );
    const transformer = transformerOf(createQueryCollection);

    expect(transformer(buildOrg({ allowPersonalTokens: true }, true))).toEqual({
      _id: 1,
      login: "reviewflow",
      status: "active",
      allowPersonalTokens: true,
      paidEnabled: true,
    });
    expect(transformer(buildOrg({}))).toMatchObject({
      allowPersonalTokens: false,
      paidEnabled: false,
    });
  });
});

describe("queryMyOrgs installation", () => {
  it("gives the installation of an org, absent once uninstalled", async () => {
    const { mongoStores, createQueryCollection } = createStores();

    await fetchQuery(
      createOrgsService({ mongoStores }, scopes).queries.queryMyOrgs(
        {},
        loggedInUser,
      ),
    );
    const transformer = transformerOf(createQueryCollection);

    expect(
      transformer({ ...buildOrg({}), installationId: 621_300 }),
    ).toMatchObject({ installationId: 621_300 });
    expect(transformer(buildOrg({}))).toMatchObject({
      installationId: undefined,
    });
  });
});

describe("queryOrgTeams", () => {
  const withOrgTeams = (mongoStores: MongoStores) => {
    const createTeamsQuery = vi.fn(fakeQuery);
    const findHiddenTeam = vi.fn((): Promise<{ _id: number } | undefined> =>
      Promise.resolve(undefined),
    );
    return {
      mongoStores: {
        ...mongoStores,
        orgTeams: {
          createQueryCollection: createTeamsQuery,
          findOne: findHiddenTeam,
        },
      } as unknown as MongoStores,
      createTeamsQuery,
      findHiddenTeam,
    };
  };

  const criteriaOfMember = {
    "org.id": 1,
    $or: [{ privacy: "closed" }, { _id: { $in: [5] } }],
  };

  it.each([
    ["an owner", "admin", { "org.id": 1 }],
    ["a member outside of it", "member", criteriaOfMember],
  ])("lists a secret team as visible to %s", async (_, role, criteria) => {
    const { mongoStores, createTeamsQuery, findHiddenTeam } = withOrgTeams(
      createStores().mongoStores,
    );
    findHiddenTeam.mockResolvedValue({ _id: 9 });
    vi.mocked(callBotApiForJson).mockResolvedValue({ role });

    await fetchQuery(
      createOrgsService({ mongoStores }, scopes).queries.queryOrgTeams(
        { orgId: 1 },
        loggedInUser,
      ),
    );

    expect(createTeamsQuery).toHaveBeenCalledWith(
      expect.objectContaining({ criteria }),
    );
  });

  it("lists the org's teams to a member, by id, name and slug", async () => {
    const { mongoStores, createTeamsQuery } = withOrgTeams(
      createStores().mongoStores,
    );

    await fetchQuery(
      createOrgsService({ mongoStores }, scopes).queries.queryOrgTeams(
        { orgId: 1 },
        loggedInUser,
      ),
    );

    expect(createTeamsQuery).toHaveBeenCalledWith(
      expect.objectContaining({ criteria: criteriaOfMember }),
    );
    expect(callBotApiForJson).not.toHaveBeenCalled();
    const { transformer } = (
      createTeamsQuery.mock.calls[0] as unknown as [
        { transformer: (team: unknown) => unknown },
      ]
    )[0];
    expect(
      transformer({ _id: 9, org: { id: 1 }, name: "devs", slug: "devs" }),
    ).toEqual({ _id: 9, name: "devs", slug: "devs" });
  });

  it("refuses a user outside the org", async () => {
    const { mongoStores, createTeamsQuery } = withOrgTeams(
      createStores().mongoStores,
    );

    await expect(
      createOrgsService({ mongoStores }, scopes).queries.queryOrgTeams(
        { orgId: 2 },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(createTeamsQuery).not.toHaveBeenCalled();
  });
});
