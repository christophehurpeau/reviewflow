import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountOptionsDocument, MongoStores } from "@reviewflow/core";
import type {
  AccountOptions,
  AccountOptionsInput,
  AccountOptionsSummary,
} from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { Query } from "liwi-store";
import { createAccountOptionsService } from "./accountOptionsService.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";

const scopes: MembershipScopes = { watch: () => () => {} };

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "christophehurpeau",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
};

const orgId = 1;
const otherOrgId = 2;
const otherUserId = 43;

const respond = (status: number, body?: unknown): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: () =>
      body === undefined
        ? Promise.reject(new Error("no body"))
        : Promise.resolve(body),
  }) as unknown as Response;

interface BotCall {
  path: string;
  body: Record<string, unknown>;
}

/** the bot answers the role of the user in the org, and `writeResponse` to a write */
const stubBot = ({
  role = "admin",
  writeResponse = respond(204),
}: {
  role?: "admin" | "member";
  writeResponse?: Response;
} = {}): BotCall[] => {
  const calls: BotCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init: { body: string }) => {
      const path = url.replace(/^.*\/api\/internal/, "");
      calls.push({ path, body: JSON.parse(init.body) });
      return Promise.resolve(
        path === "/org/member-role" ? respond(200, { role }) : writeResponse,
      );
    }),
  );
  return calls;
};

const writesOf = (calls: BotCall[]): BotCall[] =>
  calls.filter(({ path }) => path !== "/org/member-role");

interface FakeQueryResult {
  result: unknown;
  meta: { total: number };
  info: { keyPath: string };
}

interface Stores {
  mongoStores: MongoStores;
  createQuerySingleItem: ReturnType<typeof vi.fn>;
}

const repositories = [
  { _id: 10, account: { id: orgId }, fullName: "reviewflow/reviewflow" },
  { _id: 11, account: { id: orgId }, fullName: "reviewflow/renamed" },
  {
    _id: 12,
    account: { id: orgId },
    fullName: "reviewflow/legacy",
    archived: true,
  },
  {
    _id: 13,
    account: { id: orgId },
    fullName: "reviewflow/old",
    archived: true,
  },
  { _id: 20, account: { id: otherOrgId }, fullName: "other/secret" },
  {
    _id: 30,
    account: { id: loggedInUser.id },
    fullName: "christophehurpeau/own",
  },
];

const orgTeams = [
  { _id: 100, org: { id: orgId }, name: "devs" },
  { _id: 200, org: { id: otherOrgId }, name: "other devs" },
];

const filterByIds = <Item extends { _id: number }>(
  items: Item[],
  criteria: { _id: { $in: number[] } },
  belongs: (item: Item) => boolean,
): Promise<Item[]> =>
  Promise.resolve(
    items.filter(
      (item) => criteria._id.$in.includes(item._id) && belongs(item),
    ),
  );

/** the user is a member of org 1, and of nothing else */
const createStores = ({
  orgStatus = "active",
  document = null,
}: {
  orgStatus?: "active" | "suspended";
  document?: AccountOptionsDocument | null;
} = {}): Stores => {
  const createQuerySingleItem = vi.fn(
    ({
      criteria,
      transformer,
    }: {
      criteria: { _id: unknown };
      transformer: (document: AccountOptionsDocument) => unknown;
    }) => ({
      fetch: <T>(onFulfilled: (result: FakeQueryResult) => T) => {
        const matches = document !== null && criteria._id === document._id;
        return Promise.resolve(
          onFulfilled({
            result: matches ? transformer(document) : null,
            meta: { total: matches ? 1 : 0 },
            info: { keyPath: "_id" },
          }),
        );
      },
    }),
  );

  const mongoStores: any = {
    orgMembers: {
      findOne: ({ "org.id": memberOrgId }: Record<string, number>) =>
        Promise.resolve(
          memberOrgId === orgId
            ? {
                _id: "1_42",
                org: { id: orgId, login: "reviewflow" },
                user: { id: loggedInUser.id },
              }
            : null,
        ),
    },
    orgs: {
      findByKey: (id: number) =>
        Promise.resolve(
          id === orgId
            ? { _id: orgId, login: "reviewflow", status: orgStatus }
            : null,
        ),
    },
    repositories: {
      findAll: (criteria: { _id: { $in: number[] }; "account.id": number }) =>
        filterByIds(
          repositories,
          criteria,
          ({ account }) => account.id === criteria["account.id"],
        ),
      findByKey: (id: number) =>
        Promise.resolve(repositories.find(({ _id }) => _id === id)),
    },
    orgTeams: {
      findAll: (criteria: { _id: { $in: number[] }; "org.id": number }) =>
        filterByIds(
          orgTeams,
          criteria,
          ({ org }) => org.id === criteria["org.id"],
        ),
    },
    accountOptions: { createQuerySingleItem },
  };

  return { mongoStores, createQuerySingleItem };
};

const createService = (mongoStores: MongoStores) =>
  createAccountOptionsService({ mongoStores }, scopes);

const fetchSummary = async (
  query: Query<any, any> | Promise<Query<any, any>>,
): Promise<AccountOptionsSummary | null> => {
  const resolved = await query;
  return resolved.fetch(({ result }) => result as AccountOptionsSummary | null);
};

const options = (
  overrides: Partial<AccountOptionsInput> = {},
): AccountOptionsInput => ({ ...defaultAccountOptions, ...overrides });

const storedOptions = (
  overrides: Partial<AccountOptions> = {},
): AccountOptions => ({ ...defaultAccountOptions, ...overrides });

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.stubEnv("INTERNAL_API_SECRET", "internal-secret");
  vi.stubEnv("BOT_INTERNAL_URL", "");
});

describe("queryAccountOptions", () => {
  it("lets a member read the org's options, not editable", async () => {
    stubBot({ role: "member" });
    const { mongoStores } = createStores({
      document: {
        _id: orgId,
        created: new Date(0),
        updated: new Date(0),
        accountType: "Organization",
        options: storedOptions({ requiresReviewRequest: true }),
        changedBy: { id: 7, login: "owner", at: new Date(0), via: "webapp" },
        repositorySync: {
          repository: { id: 10, name: "reviewflow" },
          blobSha: "blob",
          commitSha: "commit",
          syncedAt: new Date(2),
          pending: {
            blobSha: "next-blob",
            options: storedOptions(),
            changedBy: {
              id: 7,
              login: "owner",
              at: new Date(0),
              via: "webapp",
            },
          },
          divergence: { reason: "pushed by a member", at: new Date(1) },
        },
      },
    });

    const summary = await fetchSummary(
      createService(mongoStores).queries.queryAccountOptions(
        { accountId: orgId },
        loggedInUser,
      ),
    );

    expect(summary).toEqual({
      _id: orgId,
      accountType: "Organization",
      options: storedOptions({ requiresReviewRequest: true }),
      changedBy: { login: "owner", at: new Date(0), via: "webapp" },
      repositorySync: {
        repository: { id: 10, name: "reviewflow" },
        commitSha: "commit",
        syncedAt: new Date(2),
        divergence: { reason: "pushed by a member", at: new Date(1) },
        disabled: undefined,
        pending: true,
      },
      viewerCanEdit: false,
    });
  });

  it("answers the default options, editable by an owner, while none are stored", async () => {
    stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    const summary = await fetchSummary(
      createService(mongoStores).queries.queryAccountOptions(
        { accountId: orgId },
        loggedInUser,
      ),
    );

    expect(summary).toEqual({
      _id: orgId,
      accountType: "Organization",
      options: defaultAccountOptions,
      viewerCanEdit: true,
    });
  });

  it("lets the user read and edit their personal account's options", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    const summary = await fetchSummary(
      createService(mongoStores).queries.queryAccountOptions(
        { accountId: loggedInUser.id },
        loggedInUser,
      ),
    );

    expect(summary).toMatchObject({
      accountType: "User",
      options: defaultAccountOptions,
      viewerCanEdit: true,
    });
    expect(calls).toEqual([]);
  });

  it("refuses a user outside the org", async () => {
    stubBot();
    const { mongoStores, createQuerySingleItem } = createStores();

    await expect(
      createService(mongoStores).queries.queryAccountOptions(
        { accountId: otherOrgId },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(createQuerySingleItem).not.toHaveBeenCalled();
  });

  it("refuses an org suspended or uninstalled", async () => {
    stubBot();
    const { mongoStores } = createStores({ orgStatus: "suspended" });

    await expect(
      createService(mongoStores).queries.queryAccountOptions(
        { accountId: orgId },
        loggedInUser,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("setAccountOptions", () => {
  const setOptions = (
    mongoStores: MongoStores,
    accountId: number,
    input: unknown,
  ) =>
    createService(mongoStores).operations.setAccountOptions(
      { accountId, options: input as AccountOptionsInput, basedOn: 1000 },
      loggedInUser,
    );

  it("forwards an owner's options to the bot, with the stored names", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await setOptions(
      mongoStores,
      orgId,
      options({
        lintPullRequestTitleWithConventionalCommit: [
          { id: 11, name: "old-name" },
        ],
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [{ id: 10, name: "reviewflow" }],
            commitAuthorsTeams: [{ id: 100, name: "old-devs" }],
            slackChannelOnMerge: "C0123ABCD",
          },
        ],
        autoApproveLabel: { authors: [{ login: "renovate[bot]" }] },
      }),
    );

    expect(writesOf(calls)).toEqual([
      {
        path: "/account/options",
        body: {
          accountId: orgId,
          options: {
            ...defaultAccountOptions,
            lintPullRequestTitleWithConventionalCommit: [
              { id: 11, name: "renamed" },
            ],
            approveOnLabel: [
              {
                labelNames: ["risk: low"],
                repositories: [{ id: 10, name: "reviewflow" }],
                commitAuthorsTeams: [{ id: 100, name: "devs" }],
                slackChannelOnMerge: "C0123ABCD",
              },
            ],
            autoApproveLabel: { authors: [{ login: "renovate[bot]" }] },
          },
          basedOn: 1000,
          changedBy: { id: loggedInUser.id, login: loggedInUser.login },
        },
      },
    ]);
  });

  it("refuses a member who is not an owner", async () => {
    const calls = stubBot({ role: "member" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(mongoStores, orgId, options()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses an org suspended or uninstalled, without asking github", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores({ orgStatus: "suspended" });

    await expect(
      setOptions(mongoStores, orgId, options()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(calls).toEqual([]);
  });

  it("lets the user write their personal account's options", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await setOptions(
      mongoStores,
      loggedInUser.id,
      options({
        lintPullRequestTitleWithConventionalCommit: [{ id: 30, name: "own" }],
      }),
    );

    expect(calls).toEqual([
      expect.objectContaining({ path: "/account/options" }),
    ]);
  });

  it("refuses another user's personal account", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await expect(
      setOptions(mongoStores, otherUserId, options()),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(calls).toEqual([]);
  });

  it("refuses a repository of another account", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(
        mongoStores,
        orgId,
        options({
          approveOnLabel: [
            {
              labelNames: ["risk: low"],
              repositories: [{ id: 20, name: "secret" }],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "`secret` is not a repository of this account",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("forwards the public holidays, and refuses those of an unknown place", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await setOptions(mongoStores, orgId, options({ publicHolidays: "FR-57" }));
    expect(writesOf(calls)).toHaveLength(1);

    await expect(
      setOptions(mongoStores, orgId, options({ publicHolidays: "FR-ZZ" })),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "No country or region has the code `FR-ZZ`",
    });
    expect(writesOf(calls)).toHaveLength(1);
  });

  it("refuses an archived repository, naming it", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(
        mongoStores,
        orgId,
        options({
          lintPullRequestTitleWithConventionalCommit: [
            { id: 10, name: "reviewflow" },
            { id: 12, name: "legacy" },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "`legacy` is archived: remove it from the options",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses archived repositories of both lists, naming each once", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(
        mongoStores,
        orgId,
        options({
          lintPullRequestTitleWithConventionalCommit: [
            { id: 12, name: "legacy" },
          ],
          approveOnLabel: [
            {
              labelNames: ["risk: low"],
              repositories: [
                { id: 13, name: "old" },
                { id: 12, name: "legacy" },
              ],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "`legacy`, `old` are archived: remove them from the options",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses a repository sent without its id", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(mongoStores, orgId, {
        ...options(),
        lintPullRequestTitleWithConventionalCommit: [{ name: "reviewflow" }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses a team of another org", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(
      setOptions(
        mongoStores,
        orgId,
        options({
          approveOnLabel: [
            {
              labelNames: ["risk: low"],
              repositories: [{ id: 10, name: "reviewflow" }],
              commitAuthorsTeams: [{ id: 200, name: "other devs" }],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "`other devs` is not a team of this organization",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses teams on a personal account", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await expect(
      setOptions(
        mongoStores,
        loggedInUser.id,
        options({
          approveOnLabel: [
            {
              labelNames: ["risk: low"],
              repositories: [{ id: 30, name: "own" }],
              commitAuthorsTeams: [{ id: 100, name: "devs" }],
            },
          ],
        }),
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(calls).toEqual([]);
  });

  it("refuses options with an unknown key", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await expect(
      setOptions(mongoStores, loggedInUser.id, { ...options(), extra: true }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(calls).toEqual([]);
  });

  it("surfaces the bot's reason when the sync repository refuses the write", async () => {
    const reason =
      "GitHub refused to commit reviewflow/config: protected branch";
    stubBot({ role: "admin", writeResponse: respond(409, { error: reason }) });
    const { mongoStores } = createStores();

    await expect(
      setOptions(mongoStores, orgId, options()),
    ).rejects.toMatchObject({ code: "CONFLICT", message: reason });
  });
});

describe("setAccountOptionsRepositorySync", () => {
  const setSync = (
    mongoStores: MongoStores,
    accountId: number,
    repositoryId: number | null,
  ) =>
    createService(mongoStores).operations.setAccountOptionsRepositorySync(
      { accountId, repositoryId },
      loggedInUser,
    );

  it("forwards a repository of the account to the bot", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await setSync(mongoStores, orgId, 10);

    expect(writesOf(calls)).toEqual([
      {
        path: "/account/options/repository-sync",
        body: {
          accountId: orgId,
          repositoryId: 10,
          changedBy: { id: loggedInUser.id, login: loggedInUser.login },
        },
      },
    ]);
  });

  it("forwards stopping the sync", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await setSync(mongoStores, loggedInUser.id, null);

    expect(calls).toEqual([
      expect.objectContaining({
        path: "/account/options/repository-sync",
        body: expect.objectContaining({ repositoryId: null }),
      }),
    ]);
  });

  it("refuses a repository of another account", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(setSync(mongoStores, orgId, 20)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses an archived repository", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await expect(setSync(mongoStores, orgId, 12)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "`legacy` is archived: an archived repository takes no commit",
    });
    expect(writesOf(calls)).toEqual([]);
  });

  it("refuses a member who is not an owner", async () => {
    const calls = stubBot({ role: "member" });
    const { mongoStores } = createStores();

    await expect(setSync(mongoStores, orgId, 10)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(writesOf(calls)).toEqual([]);
  });
});

describe("overwriteAccountOptionsRepository", () => {
  const overwrite = (mongoStores: MongoStores, accountId: number) =>
    createService(mongoStores).operations.overwriteAccountOptionsRepository(
      { accountId },
      loggedInUser,
    );

  it("forwards an owner's overwrite to the bot", async () => {
    const calls = stubBot({ role: "admin" });
    const { mongoStores } = createStores();

    await overwrite(mongoStores, orgId);

    expect(writesOf(calls)).toEqual([
      {
        path: "/account/options/repository-sync/overwrite",
        body: {
          accountId: orgId,
          changedBy: { id: loggedInUser.id, login: loggedInUser.login },
        },
      },
    ]);
  });

  it("refuses another user's personal account", async () => {
    const calls = stubBot();
    const { mongoStores } = createStores();

    await expect(overwrite(mongoStores, otherUserId)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(calls).toEqual([]);
  });
});
