import { describe, expect, it, vi } from "vitest";
import type { MongoStores } from "@reviewflow/core";
import {
  declineReasonMaxLength,
  defaultAccountOptions,
} from "@reviewflow/modules";
import type { ServiceResource } from "liwi-resources-server";
import { createMessageHandler } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createResourcesServerService } from "./index.ts";

const user: AuthenticatedWsUser = {
  id: 1,
  login: "ada",
  accessToken: "gh-token",
  sessionId: "session-1",
  signedInAt: 0,
};

/** the only store read before a handler: `withLiveSession` */
const findSession = vi.fn(() => Promise.resolve({ _id: user.sessionId }));

const service = createResourcesServerService({
  mongoStores: {
    authSessions: { findByKey: findSession },
  } as unknown as MongoStores,
});

type Schemas = Record<
  string,
  NonNullable<
    NonNullable<ServiceResource<any>["paramsSchemas"]>["operations"]
  >[string]
>;

interface Described {
  handlers: string[];
  schemas: Schemas;
}

const describeResource = (
  resourceName: string,
  kind: "operations" | "queries",
): Described => {
  const resource = service.getServiceResource(resourceName);
  return {
    handlers: Object.keys(resource[kind]),
    schemas: (resource.paramsSchemas?.[kind] ?? {}) as Schemas,
  };
};

const statsParams = {
  accountId: 2,
  scope: "team",
  teamId: 3,
  repoIds: [4, 5],
  includeBots: false,
  granularity: "week",
  from: "2026-01-05",
};
const { granularity, from, ...statsScopeParams } = statsParams;
const ref = { ownerRepo: "octo-org/web.app", number: 412 };
const sha = "a".repeat(40);

/** what the webapp sends, one or more params per query and operation taking some */
const clientParams: Record<
  string,
  { queries?: Record<string, object[]>; operations?: Record<string, object[]> }
> = {
  users: {
    operations: {
      setMergeBy: [{ mergeBy: "self" }, { mergeBy: null }],
      setOpenPullRequestsIn: [{ openPullRequestsIn: "app" }],
    },
  },
  orgs: {
    queries: {
      queryOrgSettings: [{ orgLogin: "octo-org" }],
      queryMyDmSettings: [{ orgId: 2 }],
      queryOrgPersonalTokensPolicy: [{ orgId: 2 }],
      queryOrgMergeByPolicy: [{ orgId: 2 }],
      queryOrgTeams: [{ orgId: 2 }],
    },
    operations: {
      setDmSetting: [
        { orgId: 2, target: "feed", key: "pr-review", value: false },
      ],
      setTeamSilenced: [
        { orgId: 2, target: "slack", teamId: 3, silenced: true },
      ],
      forceSync: [{ orgId: 2 }],
      setAllowPersonalTokens: [{ orgId: 2, allow: true }],
      setMyOrgMergeBy: [
        { orgId: 2, mergeBy: "reviewflow" },
        { orgId: 2, mergeBy: null },
      ],
      setOrgMergeBy: [{ orgId: 2, mergeBy: null }],
    },
  },
  accountOptions: {
    queries: { queryAccountOptions: [{ accountId: 2 }] },
    operations: {
      setAccountOptions: [
        { accountId: 2, options: defaultAccountOptions, basedOn: null },
        // refused by the handler, which names the option
        { accountId: 2, options: { unknownOption: true }, basedOn: 1 },
      ],
      setAccountOptionsRepositorySync: [
        { accountId: 2, repositoryId: 4 },
        { accountId: 2, repositoryId: null },
      ],
      overwriteAccountOptionsRepository: [{ accountId: 2 }],
    },
  },
  repositories: {
    queries: {
      queryAccountRepositories: [{ accountId: 2 }],
      queryRepository: [{ accountId: 2, name: "web.app" }],
    },
    operations: {
      syncRepository: [{ accountId: 2, repositoryId: 4 }],
      getRepositoryLabels: [{ accountId: 2, repositoryId: 4 }],
    },
  },
  prs: {
    queries: {
      queryMyPrs: [
        ...[
          "re-requested-reviews",
          "requested-reviews",
          "ready-to-merge",
          "changes-requested",
          "waiting-for-review",
          "opened-missing-review-request",
          "drafts",
          "closed",
        ].map((bucket) => ({ accountId: null, bucket })),
        { accountId: 2, bucket: "drafts" },
      ],
    },
    operations: {
      getPrHeading: [{ prId: "2_4_412" }],
      startReview: [{ prId: "2_4_412" }],
      getReviewDecline: [{ prId: "2_4_412" }],
      declineReview: [
        { prId: "2_4_412", reason: "I do not know this code" },
        { prId: "2_4_412", reason: null },
      ],
      enableAutoMerge: [
        { prId: "2_4_412", headSha: sha, withSkipCi: true },
        { prId: "2_4_412", headSha: null, withSkipCi: false },
      ],
    },
  },
  pullRequests: {
    operations: {
      getReviewflowPr: [ref],
      getPart: ["detail", "checks", "timeline", "commits", "files"].map(
        (part) => ({ ...ref, part }),
      ),
      getCandidates: [ref],
      getRevisions: [{ ...ref, subjectId: "PR_kwDO" }],
      getDiff: [{ ...ref, head: sha, base: sha }],
      edit: [
        { ...ref, edit: { kind: "viewed", path: "src/a.ts", viewed: true } },
        {
          ...ref,
          edit: {
            kind: "editComment",
            target: "review",
            databaseId: 7,
            body: "$set the title",
          },
        },
      ],
    },
  },
  notifications: {
    queries: {
      queryMyNotifications: [
        { filter: "todo" },
        // the webapp leaves out a filter as `undefined`
        { filter: "all", accountId: undefined, type: undefined },
        { filter: "all", accountId: 2, type: "team-review" },
      ],
    },
  },
  stats: {
    queries: {
      queryPrStats: [
        statsParams,
        {
          accountId: null,
          scope: "me",
          includeBots: false,
          granularity: "day",
          from,
        },
      ],
      queryPrCycleTimes: [{ ...statsParams, workingDaysOnly: true }],
      queryPrReviewResults: [{ ...statsParams, repoIds: [] }],
      queryReviewLoad: [{ ...statsParams, scope: "account", granularity }],
      queryWaitingPrs: [{ ...statsScopeParams, workingDaysOnly: false }],
      queryStatsCalendars: [{ accountId: null }, { accountId: 2 }],
    },
  },
  personalTokens: {
    operations: {
      // refused by the handler, whose message is shown
      createPersonalToken: [{ name: "cli" }, { name: "" }],
      regeneratePersonalToken: [{ tokenId: "token-1" }],
      revokePersonalToken: [{ tokenId: "token-1" }],
    },
  },
  authSessions: {
    operations: { revokeAuthSession: [{ sessionId: "session-2" }] },
  },
  admin: {
    operations: {
      setAccountPaidEnabled: [
        { accountId: 2, accountType: "Organization", enabled: true },
      ],
    },
  },
};

/** their handler reads no params */
const withoutParams = new Set([
  "accountOptions.queryPublicHolidaysCountries",
  "admin.queryAdminOrgs",
  "admin.queryAdminUsers",
  "authSessions.queryMyAuthSessions",
  "authSessions.revokeOtherAuthSessions",
  "orgs.queryMyOrgs",
  "personalTokens.queryMyPersonalTokens",
  "users.forceSync",
  "users.getAuthenticatedUser",
  "users.queryMe",
]);

const kinds = ["queries", "operations"] as const;

const cases = Object.entries(clientParams).flatMap(([resourceName, byKind]) =>
  kinds.flatMap((kind) =>
    Object.entries(byKind[kind] ?? {}).flatMap(([key, paramsList]) =>
      paramsList.map((params) => ({ resourceName, kind, key, params })),
    ),
  ),
);

/** as the server gets them: `undefined` is not sent */
const overTheWire = (params: object): unknown =>
  JSON.parse(JSON.stringify(params));

describe("paramsSchemas", () => {
  it("covers every query and operation reading params", () => {
    const uncovered = [...service.serviceResources.keys()].flatMap(
      (resourceName) =>
        kinds.flatMap((kind) => {
          const { handlers, schemas } = describeResource(resourceName, kind);
          return handlers
            .filter((key) => !schemas[key])
            .map((key) => `${resourceName}.${key}`);
        }),
    );

    expect(new Set(uncovered)).toEqual(withoutParams);
  });

  it("is tested with the params of every schema", () => {
    const schemaKeys = [...service.serviceResources.keys()].flatMap(
      (resourceName) =>
        kinds.flatMap((kind) =>
          Object.keys(describeResource(resourceName, kind).schemas).map(
            (key) => `${resourceName}.${key}`,
          ),
        ),
    );

    expect(
      new Set(cases.map(({ resourceName, key }) => `${resourceName}.${key}`)),
    ).toEqual(new Set(schemaKeys));
  });

  it.each(cases)(
    "accepts what the webapp sends to $resourceName.$key, whole",
    async ({ resourceName, kind, key, params }) => {
      const sent = overTheWire(params);
      const { schemas } = describeResource(resourceName, kind);

      await expect(
        Promise.resolve(schemas[key]!["~standard"].validate(sent)),
      ).resolves.toEqual({ value: sent });
    },
  );

  it.each([
    // refused by the handler, which asks to reload the page
    ["accountOptions", "setAccountOptions", { accountId: 2, options: {} }, {}],
    [
      "prs",
      "enableAutoMerge",
      { prId: "2_4_412" },
      { headSha: null, withSkipCi: false },
    ],
  ])(
    "leaves the params of an older client to the handler of %s.%s",
    async (resourceName, key, params, added) => {
      const { schemas } = describeResource(resourceName, "operations");

      await expect(
        Promise.resolve(schemas[key]!["~standard"].validate(params)),
      ).resolves.toEqual({ value: { ...params, ...added } });
    },
  );

  it.each([
    ["no reason", undefined],
    ["a blank reason", "  \n"],
    ["a reason too long", "a".repeat(declineReasonMaxLength + 1)],
  ])("refuses to decline a review with %s", async (_name, reason) => {
    const { schemas } = describeResource("prs", "operations");

    await expect(
      Promise.resolve(
        schemas.declineReview!["~standard"].validate({
          prId: "2_4_412",
          reason,
        }),
      ),
    ).resolves.toHaveProperty("issues");
  });

  it.each([
    { type: "fetch", key: "queryMyDmSettings", params: { orgId: "2" } },
    { type: "fetch", key: "queryOrgTeams", params: { orgId: { $ne: 0 } } },
    {
      type: "do",
      operationKey: "setAllowPersonalTokens",
      params: { orgId: 2, allow: { nested: true } },
    },
    {
      type: "do",
      operationKey: "setDmSetting",
      params: { orgId: 2, target: "feed", key: "a.b", value: true },
    },
  ] as const)(
    "refuses $params before the handler runs",
    async ({ type, ...payload }) => {
      findSession.mockClear();
      const { messageHandler } = createMessageHandler(service, user, true);

      await expect(
        messageHandler(
          { type, id: 1, payload: { resourceName: "orgs", ...payload } } as any,
          vi.fn(),
        ),
      ).rejects.toMatchObject({ code: "INVALID_PARAMS" });
      expect(findSession).not.toHaveBeenCalled();
    },
  );
});
