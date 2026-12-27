import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  MergedPrFacts,
  MongoStores,
  OrgMember,
  OrgTeam,
  ReviewflowPr,
} from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { PrStatsPoint, QueryPrStatsParams } from "@reviewflow/modules";
import type { QuerySubscription, SubscribeCallback } from "liwi-store";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createWatcherSlots, withLiveUpdatesGate } from "./liveUpdatesGate.ts";
import { createMembershipScopes } from "./membershipScopes.ts";
import type { PaidAccounts } from "./paidAccounts.ts";
import type { StatsServiceDependencies } from "./statsService.ts";
import { createStatsService } from "./statsService.ts";
import {
  createSubscriptionSlots,
  withSubscriptionLimits,
} from "./subscriptionLimits.ts";

type OrgMembersListener = Parameters<MongoStores["orgMembers"]["subscribe"]>[0];
type PrsListener = Parameters<MongoStores["prs"]["subscribe"]>[0];
type ReadStats = NonNullable<StatsServiceDependencies["readStats"]>;
type ReadMergedPrs = NonNullable<StatsServiceDependencies["readMergedPrs"]>;
type ReadLoad = NonNullable<StatsServiceDependencies["readLoad"]>;
type FindWaiting = NonNullable<StatsServiceDependencies["findWaiting"]>;
type ReadWaiting = NonNullable<StatsServiceDependencies["readWaiting"]>;
type ReadReadableRepositoryIds = NonNullable<
  StatsServiceDependencies["readReadableRepositoryIds"]
>;

const org = 1;
const otherOrg = 2;
const strangersOrg = 3;
const me = 42;
const teammate = 43;
const backend = 7;
const strangersTeam = 9;
const settleMs = 1000;
const minIntervalMs = 10_000;
const now = new Date("2026-12-10T15:00:00Z");

const orgMember = (
  orgId: number,
  userId: number,
  teamIds: number[] = [],
): OrgMember => ({
  _id: `${orgId}_${userId}`,
  org: { id: orgId, login: `org-${orgId}` },
  user: { id: userId, login: `user-${userId}` },
  teams: teamIds.map((id) => ({ id, name: `team-${id}`, slug: `team-${id}` })),
  created: now,
  updated: now,
});

const orgTeam = (id: number, orgId: number): OrgTeam => ({
  _id: id,
  org: { id: orgId, login: `org-${orgId}` },
  name: `team-${id}`,
  slug: `team-${id}`,
  description: null,
  privacy: "closed",
  created: now,
  updated: now,
});

const prOf = (accountId: number, id = `pr-${accountId}`): ReviewflowPr =>
  ({
    _id: id,
    account: { id: accountId, login: `org-${accountId}`, type: "Organization" },
  }) as unknown as ReviewflowPr;

const point = (start: string, merged: number): PrStatsPoint => ({
  start,
  merged,
  mergedByAccount: { [org]: merged },
  closed: 0,
  opened: { merged: 0, closed: 0, open: 0 },
});

const hourMs = 60 * 60 * 1000;

/** ready on a Friday at noon, merged `hours` later */
const mergedAfter = (hours: number): MergedPrFacts => {
  const readyAt = new Date("2026-12-04T12:00:00Z");
  return {
    accountId: org,
    readyAt,
    closedAt: new Date(readyAt.getTime() + hours * hourMs),
  };
};

const mine: QueryPrStatsParams = {
  accountId: org,
  scope: "me",
  includeBots: false,
  granularity: "week",
  from: "2026-10-01",
};
const everyone: QueryPrStatsParams = { ...mine, scope: "account" };
const ofBackend: QueryPrStatsParams = {
  ...mine,
  scope: "team",
  teamId: backend,
};
const workingDays = { workingDaysOnly: true };

interface HarnessData {
  members: OrgMember[];
  teams: OrgTeam[];
  /** the accounts the admin enabled the paid features for */
  paidAccountIds: Set<number>;
  /** what the pipelines would count */
  points: PrStatsPoint[];
  /** what the merged pull requests would be read as */
  mergedPrs: MergedPrFacts[];
  waitingPrs: Awaited<ReturnType<ReadWaiting>>;
  /** the public holidays option of the accounts having one */
  publicHolidays: Map<number, string>;
}

interface Harness {
  data: HarnessData;
  paid: PaidAccounts;
  /** as the admin switching the paid features of an account */
  setPaidEnabled: (accountId: number, isEnabled: boolean) => void;
  user: AuthenticatedWsUser;
  service: ReturnType<typeof createStatsService>;
  readStats: ReturnType<typeof vi.fn<ReadStats>>;
  readMergedPrs: ReturnType<typeof vi.fn<ReadMergedPrs>>;
  readLoad: ReturnType<typeof vi.fn<ReadLoad>>;
  findWaiting: ReturnType<typeof vi.fn<FindWaiting>>;
  readReadableRepositoryIds: ReturnType<
    typeof vi.fn<ReadReadableRepositoryIds>
  >;
  /** the scope and params of the last read */
  lastRead: () => Parameters<ReadStats>[0];
  emitPrs: PrsListener;
  emitOrgMembers: OrgMembersListener;
  prsListenerCount: () => number;
  received: Parameters<SubscribeCallback<any, PrStatsPoint[]>>[];
  /** the series sent, oldest first */
  sent: () => unknown[];
  query: (
    params: QueryPrStatsParams,
  ) => ReturnType<
    ReturnType<typeof createStatsService>["queries"]["queryPrStats"]
  >;
  /** wrapped: a subscription is a thenable, returned bare it would be awaited away */
  open: (
    params: QueryPrStatsParams,
  ) => Promise<{ subscription: QuerySubscription }>;
}

const matchesMember =
  (criteria: Record<string, number>) =>
  (member: OrgMember): boolean =>
    (criteria["org.id"] === undefined ||
      member.org.id === criteria["org.id"]) &&
    (criteria["user.id"] === undefined ||
      member.user.id === criteria["user.id"]) &&
    (criteria["teams.id"] === undefined ||
      member.teams.some(({ id }) => id === criteria["teams.id"]));

/**
 * The user belongs to `org` (team `backend`) and `otherOrg`; a teammate shares
 * the team. Their own account and both orgs have the paid features.
 */
const createHarness = (): Harness => {
  const prsListeners = new Set<PrsListener>();
  const orgMembersListeners = new Set<OrgMembersListener>();
  const received: Harness["received"] = [];
  // the membership cache is keyed on this object, so no two cases may share one
  const user: AuthenticatedWsUser = {
    id: me,
    login: "chris",
    accessToken: "t",
    sessionId: "session-id",
    signedInAt: Date.now(),
  };
  const data: HarnessData = {
    members: [
      orgMember(org, me, [backend]),
      orgMember(org, teammate, [backend]),
      orgMember(org, 44),
      orgMember(otherOrg, me),
      orgMember(strangersOrg, 50, [strangersTeam]),
    ],
    teams: [orgTeam(backend, org), orgTeam(strangersTeam, strangersOrg)],
    paidAccountIds: new Set([me, org, otherOrg]),
    points: [point("2026-12-07", 1)],
    mergedPrs: [mergedAfter(3)],
    waitingPrs: [],
    publicHolidays: new Map(),
  };
  const paidWatchers = new Set<{
    getAccountIds: () => readonly number[];
    onChange: () => void;
  }>();
  const paid: PaidAccounts = {
    findEnabled: (ids) =>
      Promise.resolve(new Set(ids.filter((id) => data.paidAccountIds.has(id)))),
    watch: (getAccountIds, onChange) => {
      const watcher = { getAccountIds, onChange };
      paidWatchers.add(watcher);
      return () => paidWatchers.delete(watcher);
    },
  };
  const readStats = vi.fn<ReadStats>(() =>
    Promise.resolve(structuredClone(data.points)),
  );
  const readMergedPrs = vi.fn<ReadMergedPrs>(() =>
    Promise.resolve(structuredClone(data.mergedPrs)),
  );
  const readLoad = vi.fn<ReadLoad>(({ statsScope }) =>
    Promise.resolve({
      scope: statsScope,
      reviews: 0,
      reviewers: 0,
      points: [],
    }),
  );
  const findWaiting = vi.fn<FindWaiting>(() =>
    Promise.resolve(data.waitingPrs),
  );
  const readWaiting = vi.fn<ReadWaiting>((stores, ids) =>
    Promise.resolve(data.waitingPrs.filter(({ _id }) => ids.includes(_id))),
  );
  const readReadableRepositoryIds = vi.fn<ReadReadableRepositoryIds>(
    (reader, repositories) =>
      Promise.resolve(new Set(repositories.map(({ id }) => id))),
  );

  const mongoStores: any = {
    accountOptions: {
      findAll: ({ _id: { $in: accountIds } }: { _id: { $in: number[] } }) =>
        Promise.resolve(
          accountIds
            .filter((_id) => data.publicHolidays.has(_id))
            .map((_id) => ({
              _id,
              options: {
                ...defaultAccountOptions,
                publicHolidays: data.publicHolidays.get(_id),
                botUsers: [{ id: 99, login: "ci" }],
              },
            })),
        ),
    },
    orgMembers: {
      findAll: (criteria: Record<string, number>) =>
        Promise.resolve(data.members.filter(matchesMember(criteria))),
      findOne: (criteria: Record<string, number>) =>
        Promise.resolve(data.members.find(matchesMember(criteria)) ?? null),
      subscribe: (listener: OrgMembersListener) => {
        orgMembersListeners.add(listener);
        return () => orgMembersListeners.delete(listener);
      },
    },
    orgs: {
      findByKey: (orgId: number) =>
        Promise.resolve({ _id: orgId, login: `org-${orgId}` }),
      findAll: ({ _id: { $in: orgIds } }: { _id: { $in: number[] } }) =>
        Promise.resolve(
          orgIds.map((orgId) => ({ _id: orgId, login: `org-${orgId}` })),
        ),
    },
    orgTeams: {
      findOne: ({ _id, "org.id": orgId }: Record<string, number>) =>
        Promise.resolve(
          data.teams.find(
            (team) => team._id === _id && team.org.id === orgId,
          ) ?? null,
        ),
    },
    prs: {
      subscribe: (listener: PrsListener) => {
        prsListeners.add(listener);
        return () => prsListeners.delete(listener);
      },
    },
  };
  const service = createStatsService(
    { mongoStores },
    {
      scopes: createMembershipScopes(mongoStores.orgMembers),
      paid,
      readStats,
      readMergedPrs,
      readLoad,
      findWaiting,
      readWaiting,
      readReadableRepositoryIds,
      now: () => now,
      settleMs,
      minIntervalMs,
    },
  );
  const query: Harness["query"] = (params) =>
    service.queries.queryPrStats(params, user);

  return {
    data,
    paid,
    setPaidEnabled: (accountId, isEnabled) => {
      if (isEnabled) data.paidAccountIds.add(accountId);
      else data.paidAccountIds.delete(accountId);
      paidWatchers.forEach(({ getAccountIds, onChange }) => {
        if (getAccountIds().includes(accountId)) onChange();
      });
    },
    user,
    service,
    readStats,
    readMergedPrs,
    readLoad,
    findWaiting,
    readReadableRepositoryIds,
    lastRead: () => readStats.mock.lastCall![0],
    emitPrs: (action) => {
      prsListeners.forEach((listener) => listener(action));
    },
    emitOrgMembers: (action) => {
      orgMembersListeners.forEach((listener) => listener(action));
    },
    prsListenerCount: () => prsListeners.size,
    received,
    sent: () =>
      received.flatMap(([, changes]) =>
        changes.map((change) => change.type === "initial" && change.initial),
      ),
    query,
    open: async (params) => {
      const opened = await query(params);
      const subscription = opened.fetchAndSubscribe((...args) =>
        received.push(args),
      );
      await subscription;
      return { subscription };
    },
  };
};

describe("queryPrStats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the scope it reads", () => {
    const fetch = async (
      harness: Harness,
      params: QueryPrStatsParams,
    ): Promise<unknown> => {
      const query = await harness.query(params);
      return query.fetch(({ result }) => result);
    };

    it("counts only the signed-in user in the account asked", async () => {
      const harness = createHarness();

      expect(await fetch(harness, mine)).toEqual(harness.data.points);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [org],
        creatorIds: [me],
      });
    });

    it("takes the user from the session, whatever the client sends", async () => {
      const harness = createHarness();

      await fetch(harness, {
        ...mine,
        userId: teammate,
        creatorIds: [teammate],
        teamId: backend,
      } as unknown as QueryPrStatsParams);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [org],
        creatorIds: [me],
      });
    });

    it("spans the user's own account and every org they belong to without an account, when all have the paid features", async () => {
      const harness = createHarness();

      await fetch(harness, { ...mine, accountId: null });

      expect(harness.lastRead().scope).toEqual({
        accountIds: [me, org, otherOrg],
        creatorIds: [me],
      });
    });

    it("counts everyone in an org the user belongs to", async () => {
      const harness = createHarness();

      await fetch(harness, everyone);

      expect(harness.lastRead().scope).toEqual({ accountIds: [org] });
    });

    it("counts the current members of a team of the org", async () => {
      const harness = createHarness();

      await fetch(harness, ofBackend);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [org],
        creatorIds: [me, teammate],
      });
    });

    it("refuses an org the user does not belong to", async () => {
      const harness = createHarness();

      await expect(
        harness.query({ ...everyone, accountId: strangersOrg }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(harness.readStats).not.toHaveBeenCalled();
    });

    it("refuses a team of another org", async () => {
      const harness = createHarness();

      await expect(
        harness.query({ ...ofBackend, teamId: strangersTeam }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(harness.readStats).not.toHaveBeenCalled();
    });

    it("refuses an anonymous reader", async () => {
      const harness = createHarness();
      const unreachableStores: any = {};
      const service = createStatsService(
        { mongoStores: unreachableStores },
        {
          scopes: { watch: () => () => {} },
          paid: harness.paid,
          readStats: harness.readStats,
        },
      );

      await expect(
        service.queries.queryPrStats(mine, undefined),
      ).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    });
  });

  describe("the paid features", () => {
    const fetch = async (
      harness: Harness,
      params: QueryPrStatsParams,
    ): Promise<unknown> => {
      const query = await harness.query(params);
      return query.fetch(({ result }) => result);
    };

    it.each([
      ["the user's pull requests", mine],
      ["everyone's", everyone],
      ["a team's", ofBackend],
    ])(
      "refuses %s in an account without them, naming it and who to contact",
      async (name, params) => {
        const harness = createHarness();
        harness.setPaidEnabled(org, false);

        await expect(harness.query(params)).rejects.toMatchObject({
          code: "FORBIDDEN",
          message: expect.stringMatching(
            /paid features.*org-1.*contact@chapplications\.com/,
          ),
        });
        expect(harness.readStats).not.toHaveBeenCalled();
      },
    );

    it("refuses the user's own account without them", async () => {
      const harness = createHarness();
      harness.setPaidEnabled(me, false);

      await expect(
        harness.query({ ...mine, accountId: me }),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
        message: expect.stringContaining("chris"),
      });
    });

    it("counts only the accounts having them when no account is asked", async () => {
      const harness = createHarness();
      harness.setPaidEnabled(otherOrg, false);

      await fetch(harness, { ...mine, accountId: null });

      expect(harness.lastRead().scope).toEqual({
        accountIds: [me, org],
        creatorIds: [me],
      });
    });

    it("leaves the user's own account out when it does not have them", async () => {
      const harness = createHarness();
      harness.setPaidEnabled(me, false);

      await fetch(harness, { ...mine, accountId: null });

      expect(harness.lastRead().scope).toEqual({
        accountIds: [org, otherOrg],
        creatorIds: [me],
      });
    });

    it("answers with no point, and reads nothing, when no account has them", async () => {
      const harness = createHarness();
      harness.data.paidAccountIds.clear();

      expect(await fetch(harness, { ...mine, accountId: null })).toEqual([]);
      expect(harness.readStats).not.toHaveBeenCalled();
    });

    it("empties a subscription at once when its account loses them, and reads nothing more", async () => {
      const harness = createHarness();
      await harness.open(everyone);

      harness.setPaidEnabled(org, false);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.sent()).toEqual([[point("2026-12-07", 1)], []]);

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(harness.readStats).toHaveBeenCalledTimes(1);
    });

    it("fills the same subscription again when its account gets them back", async () => {
      const harness = createHarness();
      await harness.open(everyone);
      harness.setPaidEnabled(org, false);
      await vi.advanceTimersByTimeAsync(0);

      harness.setPaidEnabled(org, true);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.sent()).toEqual([
        [point("2026-12-07", 1)],
        [],
        [point("2026-12-07", 1)],
      ]);
      expect(harness.lastRead().scope).toEqual({ accountIds: [org] });
    });

    it("drops an account losing them from a subscription spanning every account", async () => {
      const harness = createHarness();
      await harness.open({ ...mine, accountId: null });
      harness.data.points = [];

      harness.setPaidEnabled(otherOrg, false);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [me, org],
        creatorIds: [me],
      });
      expect(harness.sent()).toEqual([[point("2026-12-07", 1)], []]);
    });

    it("adds an account getting them to a subscription spanning every account", async () => {
      const harness = createHarness();
      harness.setPaidEnabled(otherOrg, false);
      await harness.open({ ...mine, accountId: null });
      harness.data.points = [point("2026-12-07", 3)];

      harness.setPaidEnabled(otherOrg, true);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [me, org, otherOrg],
        creatorIds: [me],
      });
      expect(harness.sent()).toEqual([
        [point("2026-12-07", 1)],
        [point("2026-12-07", 3)],
      ]);
    });

    it("starts counting on a subscription opened when no account had them", async () => {
      const harness = createHarness();
      harness.data.paidAccountIds.clear();
      await harness.open({ ...mine, accountId: null });
      expect(harness.sent()).toEqual([[]]);

      harness.setPaidEnabled(org, true);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.sent()).toEqual([[], [point("2026-12-07", 1)]]);
      expect(harness.lastRead().scope).toEqual({
        accountIds: [org],
        creatorIds: [me],
      });
    });
  });

  describe("the params it reads with", () => {
    const readParamsOf = async (
      params: QueryPrStatsParams,
    ): Promise<Parameters<ReadStats>[0]["params"]> => {
      const harness = createHarness();
      const query = await harness.query(params);
      await query.fetch(({ result }) => result);
      return harness.lastRead().params;
    };

    it("passes the range, the repositories and the bots switch", async () => {
      expect(await readParamsOf({ ...everyone, repoIds: [10, 11] })).toEqual({
        granularity: "week",
        from: new Date("2026-10-01T00:00:00Z"),
        repoIds: [10, 11],
        includeBots: false,
      });
    });

    it("clamps a series per week to 12 months", async () => {
      expect(await readParamsOf({ ...everyone, from: "2020-01-01" })).toEqual({
        granularity: "week",
        from: new Date("2025-12-10T00:00:00Z"),
        includeBots: false,
      });
    });

    it("clamps a series per day to 90 days", async () => {
      expect(
        await readParamsOf({
          ...everyone,
          granularity: "day",
          from: "2026-06-01",
        }),
      ).toMatchObject({ from: new Date("2026-09-11T00:00:00Z") });
    });

    it("does not filter the user's own pull requests on bots", async () => {
      expect(await readParamsOf(mine)).toMatchObject({ includeBots: true });
    });

    it("keeps an empty selection of repositories empty", async () => {
      expect(await readParamsOf({ ...everyone, repoIds: [] })).toMatchObject({
        repoIds: [],
      });
    });

    it.each([
      ["every account with another scope than me", { accountId: null }],
      ["a team scope without a team", { scope: "team" }],
      ["an unknown scope", { scope: "user" }],
      ["an account that is not an id", { accountId: { $gt: 0 } }],
      ["a team that is not an id", { scope: "team", teamId: "7" }],
      ["repositories that are not ids", { repoIds: [{ $gt: 0 }] }],
      ["repositories that are not a list", { repoIds: 10 }],
      ["an unknown granularity", { granularity: "month" }],
      ["a bots switch that is not one", { includeBots: "yes" }],
      ["a start that is not a day", { from: "last year" }],
      ["a start that is not a string", { from: 20_261_001 }],
    ])("refuses %s", async (name, overrides) => {
      const harness = createHarness();

      await expect(
        harness.query({ ...everyone, ...overrides } as QueryPrStatsParams),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(harness.readStats).not.toHaveBeenCalled();
    });
  });

  describe("a live subscription", () => {
    it("sends the series when it opens", async () => {
      const harness = createHarness();

      await harness.open(everyone);

      expect(harness.received).toEqual([
        [
          null,
          [
            {
              type: "initial",
              initial: [point("2026-12-07", 1)],
              meta: { total: 1 },
              queryInfo: { keyPath: "start" },
            },
          ],
        ],
      ]);
      expect(harness.readStats).toHaveBeenCalledTimes(1);
    });

    it("reads once for a burst of changes in the account, and sends the new series", async () => {
      const harness = createHarness();
      await harness.open(everyone);
      harness.data.points = [point("2026-12-07", 2)];

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      harness.emitPrs({
        type: "updated",
        changes: [[prOf(org, "b"), prOf(org, "b")]],
      });
      harness.emitPrs({ type: "inserted", next: [prOf(org, "c")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.readStats).toHaveBeenCalledTimes(2);
      expect(harness.sent()).toEqual([
        [point("2026-12-07", 1)],
        [point("2026-12-07", 2)],
      ]);
    });

    it("waits 10 seconds before the next read, and serves the last change", async () => {
      const harness = createHarness();
      await harness.open(everyone);
      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      harness.data.points = [point("2026-12-07", 5)];
      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(minIntervalMs - 1);
      expect(harness.readStats).toHaveBeenCalledTimes(2);

      await vi.advanceTimersByTimeAsync(1);
      expect(harness.readStats).toHaveBeenCalledTimes(3);
      expect(harness.sent().at(-1)).toEqual([point("2026-12-07", 5)]);
    });

    it("does not send again a series that did not change", async () => {
      const harness = createHarness();
      await harness.open(everyone);

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.readStats).toHaveBeenCalledTimes(2);
      expect(harness.received).toHaveLength(1);
    });

    it.each<[string, Parameters<PrsListener>[0]]>([
      [
        "relayed from the bot",
        { type: "changed", keys: ["x"], next: [prOf(otherOrg, "x")] },
      ],
      [
        "updated here",
        { type: "updated", changes: [[prOf(otherOrg), prOf(otherOrg)]] },
      ],
      ["inserted", { type: "inserted", next: [prOf(otherOrg)] }],
      ["deleted here", { type: "deleted", prev: [prOf(otherOrg)] }],
    ])(
      "does not read for a pull request of another account, %s",
      async (name, action) => {
        const harness = createHarness();
        await harness.open(everyone);

        harness.emitPrs(action);
        await vi.advanceTimersByTimeAsync(60_000);

        expect(harness.readStats).toHaveBeenCalledTimes(1);
      },
    );

    it.each<[string, Parameters<PrsListener>[0]]>([
      [
        "a deletion relayed from the bot, which only carries a key",
        { type: "changed", keys: ["gone"], next: [] },
      ],
      ["a resync", { type: "resync" }],
      ["a pull request deleted here", { type: "deleted", prev: [prOf(org)] }],
    ])("reads again for %s", async (name, action) => {
      const harness = createHarness();
      await harness.open(everyone);

      harness.emitPrs(action);
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.readStats).toHaveBeenCalledTimes(2);
    });

    it("empties at once when the user leaves the org, and reads nothing more", async () => {
      const harness = createHarness();
      await harness.open(everyone);
      const membership = harness.data.members.find(
        (member) => member.org.id === org && member.user.id === me,
      )!;
      harness.data.members = harness.data.members.filter(
        (member) => member !== membership,
      );

      harness.emitOrgMembers({ type: "deleted", prev: [membership] });
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.sent()).toEqual([[point("2026-12-07", 1)], []]);
      expect(harness.readStats).toHaveBeenCalledTimes(1);

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(harness.readStats).toHaveBeenCalledTimes(1);
    });

    it("drops the org left from a series spanning every account", async () => {
      const harness = createHarness();
      await harness.open({ ...mine, accountId: null });
      const membership = harness.data.members.find(
        (member) => member.org.id === otherOrg && member.user.id === me,
      )!;
      harness.data.members = harness.data.members.filter(
        (member) => member !== membership,
      );
      harness.data.points = [];

      harness.emitOrgMembers({ type: "deleted", prev: [membership] });
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [me, org],
        creatorIds: [me],
      });
      expect(harness.sent().at(-1)).toEqual([]);
    });

    it("reads the members of the team again at each read", async () => {
      const harness = createHarness();
      await harness.open(ofBackend);
      harness.data.members = harness.data.members.filter(
        (member) => member.user.id !== teammate,
      );

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.lastRead().scope).toEqual({
        accountIds: [org],
        creatorIds: [me],
      });
    });

    it("empties when its team is deleted", async () => {
      const harness = createHarness();
      await harness.open(ofBackend);
      harness.data.teams = [];

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.sent()).toEqual([[point("2026-12-07", 1)], []]);
    });

    it("stops listening and clears its timer when stopped", async () => {
      const harness = createHarness();
      const { subscription } = await harness.open(everyone);
      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });

      subscription.stop();

      expect(harness.prsListenerCount()).toBe(0);
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(harness.readStats).toHaveBeenCalledTimes(1);
    });
  });
  describe("behind the live updates gate and the subscription slots", () => {
    const openGated = async (
      harness: Harness,
      params: QueryPrStatsParams,
    ): Promise<void> => {
      const gated = withLiveUpdatesGate(
        withSubscriptionLimits(
          harness.service,
          createSubscriptionSlots({ maxTotal: 10, maxPerUser: 10 }),
        ),
        {
          paid: harness.paid,
          scopes: { watch: () => () => {} },
          watcherSlots: createWatcherSlots(),
          spans: {
            queryPrStats: ({ accountId }) =>
              Promise.resolve(
                accountId === null ? [me, org, otherOrg] : [accountId],
              ),
          },
        },
      );
      const query = await gated.queries.queryPrStats(params, harness.user);
      await query.fetchAndSubscribe((...args) => harness.received.push(args));
    };

    const metas = (harness: Harness): unknown[] =>
      harness.received.flatMap(([, changes]) =>
        changes.map((change) => change.type === "initial" && change.meta),
      );

    it("is live for an account with the paid features", async () => {
      const harness = createHarness();
      await openGated(harness, everyone);
      harness.data.points = [point("2026-12-07", 2)];

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness.sent()).toEqual([
        [point("2026-12-07", 1)],
        [point("2026-12-07", 2)],
      ]);
      expect(metas(harness)).toEqual([
        { total: 1, liveUpdates: "live" },
        { total: 1, liveUpdates: "live" },
      ]);
    });

    it("is empty, paused, and listens to nothing when none of the user's accounts has them", async () => {
      const harness = createHarness();
      harness.data.paidAccountIds.clear();

      await openGated(harness, { ...mine, accountId: null });

      expect(harness.sent()).toEqual([[]]);
      expect(metas(harness)).toEqual([
        { total: 0, liveUpdates: "paused", liveUpdatesPausedBy: "notEnabled" },
      ]);
      expect(harness.prsListenerCount()).toBe(0);
    });

    it("ends empty and paused when its account loses the paid features", async () => {
      const harness = createHarness();
      await openGated(harness, everyone);

      harness.setPaidEnabled(org, false);
      await vi.advanceTimersByTimeAsync(0);

      expect(harness.sent().at(-1)).toEqual([]);
      expect(metas(harness).at(-1)).toEqual({
        total: 0,
        liveUpdates: "paused",
        liveUpdatesPausedBy: "notEnabled",
      });
      expect(harness.prsListenerCount()).toBe(0);
      expect(harness.readStats).toHaveBeenCalledTimes(1);
    });
  });
});

describe("the other queries", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const queriesOf = (harness: Harness) => harness.service.queries;

  describe.each([
    ["queryPrCycleTimes", "readMergedPrs"],
    ["queryPrReviewResults", "readMergedPrs"],
    ["queryReviewLoad", "readLoad"],
    ["queryWaitingPrs", "findWaiting"],
  ] as const)("%s", (queryName, readName) => {
    const open = (harness: Harness, params: QueryPrStatsParams) =>
      queriesOf(harness)[queryName](
        { ...params, ...workingDays },
        harness.user,
      );

    it("reads the scope the user was proved to read, and nothing else", async () => {
      const harness = createHarness();

      const query = await open(harness, ofBackend);
      await query.fetch(() => undefined);

      expect(harness[readName].mock.lastCall![0].scope).toEqual({
        accountIds: [org],
        creatorIds: [me, teammate],
      });
      expect(harness.readStats).not.toHaveBeenCalled();
    });

    it.each([
      [
        "an org the user does not belong to",
        { ...everyone, accountId: strangersOrg },
        "FORBIDDEN",
      ],
      [
        "a team of another org",
        { ...ofBackend, teamId: strangersTeam },
        "NOT_FOUND",
      ],
      [
        "repositories that are not ids",
        { ...everyone, repoIds: [{ $gt: 0 }] as unknown as number[] },
        "BAD_REQUEST",
      ],
    ])("refuses %s", async (name, params, code) => {
      const harness = createHarness();

      await expect(open(harness, params)).rejects.toMatchObject({ code });
      expect(harness[readName]).not.toHaveBeenCalled();
    });

    it("refuses an account without the paid features", async () => {
      const harness = createHarness();
      harness.setPaidEnabled(org, false);

      await expect(open(harness, everyone)).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });

    it("reads again when a pull request of the account changes", async () => {
      const harness = createHarness();
      const query = await open(harness, everyone);
      await query.fetchAndSubscribe(() => undefined);

      harness.emitPrs({ type: "changed", keys: ["a"], next: [prOf(org, "a")] });
      await vi.advanceTimersByTimeAsync(settleMs);

      expect(harness[readName]).toHaveBeenCalledTimes(2);
    });
  });

  it.each(["queryPrCycleTimes", "queryWaitingPrs"] as const)(
    "%s refuses a working days switch that is not one",
    async (queryName) => {
      const harness = createHarness();

      await expect(
        queriesOf(harness)[queryName](
          { ...everyone, workingDaysOnly: "yes" as unknown as boolean },
          harness.user,
        ),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    },
  );

  describe("the days off of the cycle times", () => {
    const readMergeMs = async (
      harness: Harness,
      workingDaysOnly: boolean,
    ): Promise<number | undefined> => {
      const query = await queriesOf(harness).queryPrCycleTimes(
        { ...everyone, workingDaysOnly },
        harness.user,
      );
      const times = await query.fetch(({ result }) => result);
      return times.find(({ step }) => step === "merge")?.overall?.medianMs;
    };

    it("leaves out the weekend, unless every day is asked for", async () => {
      const harness = createHarness();
      harness.data.mergedPrs = [mergedAfter(72)];

      expect(await readMergeMs(harness, true)).toBe(24 * hourMs);
      expect(await readMergeMs(harness, false)).toBe(72 * hourMs);
    });

    it("leaves out the public holidays the account chose", async () => {
      const harness = createHarness();
      const readyAt = new Date("2026-05-07T10:00:00Z");
      harness.data.mergedPrs = [
        // over May 8th, a Friday, and the weekend
        { accountId: org, readyAt, closedAt: new Date("2026-05-11T10:00:00Z") },
      ];

      expect(await readMergeMs(harness, true)).toBe(48 * hourMs);
      harness.data.publicHolidays.set(org, "FR");
      expect(await readMergeMs(harness, true)).toBe(24 * hourMs);
    });
  });

  describe("queryReviewLoad", () => {
    const load = async (harness: Harness, params: QueryPrStatsParams) => {
      const query = await queriesOf(harness).queryReviewLoad(
        params,
        harness.user,
      );
      await query.fetch(() => undefined);
      return harness.readLoad.mock.lastCall![0];
    };

    it("tells the user's part, and leaves out the bot accounts", async () => {
      const harness = createHarness();
      harness.data.publicHolidays.set(org, "FR");

      expect(await load(harness, everyone)).toMatchObject({
        statsScope: "account",
        viewerId: me,
        botUserIds: [99],
      });
    });

    it("only counts the reviews of bots' pull requests when asked, the user's own too", async () => {
      const harness = createHarness();

      const own = await load(harness, mine);
      const ownWithBots = await load(harness, { ...mine, includeBots: true });

      expect(own.params.includeBots).toBe(false);
      expect(ownWithBots.params.includeBots).toBe(true);
    });
  });

  describe("queryWaitingPrs", () => {
    const waitingPr = (
      id: string,
      repoId: number,
      readyAt: string,
    ): Awaited<ReturnType<ReadWaiting>>[number] =>
      ({
        ...prOf(org, id),
        repo: { id: repoId, name: `repo-${repoId}` },
        pr: { number: 1 },
        title: id,
        isDraft: false,
        isClosed: false,
        flowDates: { readyAt: new Date(readyAt) },
      }) as unknown as Awaited<ReturnType<ReadWaiting>>[number];

    const readWaiting = async (
      harness: Harness,
      params: QueryPrStatsParams,
      workingDaysOnly = true,
    ) => {
      const query = await queriesOf(harness).queryWaitingPrs(
        { ...params, workingDaysOnly },
        harness.user,
      );
      const [waiting] = await query.fetch(({ result }) => result);
      return waiting!;
    };

    it("counts, but never lists, those in repositories the user cannot read", async () => {
      const harness = createHarness();
      harness.data.waitingPrs = [
        waitingPr("secret", 11, "2026-12-08T10:00:00Z"),
        waitingPr("shown", 10, "2026-12-09T10:00:00Z"),
      ];
      harness.readReadableRepositoryIds.mockResolvedValue(new Set([10]));

      const waiting = await readWaiting(harness, everyone);

      expect(waiting).toMatchObject({ total: 2, notReadable: 1 });
      expect(waiting.prs.map(({ title }) => title)).toEqual(["shown"]);
      expect(JSON.stringify(waiting)).not.toContain("secret");
      expect(harness.readReadableRepositoryIds).toHaveBeenCalledWith(
        harness.user,
        [
          { id: 11, owner: "org-1", name: "repo-11" },
          { id: 10, owner: "org-1", name: "repo-10" },
        ],
      );
    });

    it("does not ask github about the user's own pull requests", async () => {
      const harness = createHarness();
      harness.data.waitingPrs = [waitingPr("a", 10, "2026-12-08T10:00:00Z")];

      const { prs } = await readWaiting(harness, mine);

      expect(prs).toHaveLength(1);
      expect(harness.readReadableRepositoryIds).not.toHaveBeenCalled();
    });

    it("says how much of the wait was off", async () => {
      const harness = createHarness();
      // from Friday to Thursday, over a weekend
      harness.data.waitingPrs = [waitingPr("a", 10, "2026-12-04T15:00:00Z")];

      const daysOffMs = async (workingDaysOnly: boolean): Promise<number> => {
        const { prs } = await readWaiting(harness, everyone, workingDaysOnly);
        return prs[0]!.daysOffMs;
      };

      expect(await daysOffMs(true)).toBe(48 * hourMs);
      expect(await daysOffMs(false)).toBe(0);
    });

    it("lists 100 at most, and counts them all", async () => {
      const harness = createHarness();
      harness.data.waitingPrs = Array.from({ length: 120 }, (_, index) =>
        waitingPr(`pr-${index}`, 10, "2026-12-08T10:00:00Z"),
      );

      const waiting = await readWaiting(harness, everyone);

      expect(waiting.prs).toHaveLength(100);
      expect(waiting).toMatchObject({ total: 120, notReadable: 0 });
    });
  });

  describe("queryStatsCalendars", () => {
    const readCalendars = async (
      harness: Harness,
      accountId: number | null,
    ) => {
      const query = await queriesOf(harness).queryStatsCalendars(
        { accountId },
        harness.user,
      );
      return query.fetch(({ result }) => result);
    };

    it("says which holidays each account of the user leaves out", async () => {
      const harness = createHarness();
      harness.data.publicHolidays.set(org, "FR-57");

      expect(await readCalendars(harness, org)).toEqual([
        { accountId: org, publicHolidaysOf: "France, Département Moselle" },
      ]);
      expect(await readCalendars(harness, null)).toEqual([
        { accountId: me },
        { accountId: org, publicHolidaysOf: "France, Département Moselle" },
        { accountId: otherOrg },
      ]);
    });

    it("refuses an org the user does not belong to", async () => {
      await expect(
        readCalendars(createHarness(), strangersOrg),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });
});
