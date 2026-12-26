import { readPrCycleTimes, readPrStats } from "@reviewflow/core";
import type {
  MongoStores,
  PrStatsReadParams,
  ReadPrStatsOptions,
  ResolvedPrStatsScope,
} from "@reviewflow/core";
import {
  clampPrStatsFrom,
  paidFeaturesContactEmail,
  parseUtcDay,
} from "@reviewflow/modules";
import type {
  PrStatsGranularity,
  QueryPrStatsParams,
  StatsService,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import type { Query } from "liwi-store";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { createComputedQuery } from "./computedQuery.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import type { PaidAccounts } from "./paidAccounts.ts";
import {
  requireAccount,
  requireAccounts,
  requireAuthenticatedUser,
} from "./requireAuth.ts";

/** `prs` is written at every check, comment and review: see `createThrottledRunner` */
const defaultSettleMs = 1000;
const defaultMinIntervalMs = 10_000;
/** more than an org lists on the screen; all of them is `repoIds` left out */
const maxRepoIds = 500;

const granularities: readonly PrStatsGranularity[] = ["week", "day"];

type PrStatsCreators =
  | { of: "everyone"; accountId: number }
  | { of: "me"; accountId: number | null }
  | { of: "team"; accountId: number; teamId: number };

/** `params` once checked: it comes from the client, whatever its type says */
interface PrStatsRequest {
  creators: PrStatsCreators;
  granularity: PrStatsGranularity;
  from: Date;
  repoIds?: number[];
  includeBots: boolean;
}

const badRequest = (message: string): ResourcesServerError =>
  new ResourcesServerError("BAD_REQUEST", message);

const parseCreators = ({
  accountId,
  scope,
  teamId,
}: QueryPrStatsParams): PrStatsCreators => {
  if (accountId !== null && !Number.isInteger(accountId)) {
    throw badRequest("Invalid accountId");
  }
  if (scope === "me") return { of: "me", accountId };
  if (accountId === null) {
    throw badRequest("An account is required for this scope");
  }
  if (scope === "account") return { of: "everyone", accountId };
  if (scope !== "team") throw badRequest("Invalid scope");
  if (typeof teamId !== "number" || !Number.isInteger(teamId)) {
    throw badRequest("A team is required");
  }
  return { of: "team", accountId, teamId };
};

const parseRepoIds = (repoIds: unknown): number[] | undefined => {
  if (repoIds === undefined) return undefined;
  if (
    !Array.isArray(repoIds) ||
    repoIds.length > maxRepoIds ||
    !repoIds.every((repoId) => Number.isInteger(repoId))
  ) {
    throw badRequest("Invalid repoIds");
  }
  return repoIds;
};

const parsePrStatsParams = (params: QueryPrStatsParams): PrStatsRequest => {
  const creators = parseCreators(params);
  const repoIds = parseRepoIds(params.repoIds);
  if (!granularities.includes(params.granularity)) {
    throw badRequest("Invalid granularity");
  }
  if (typeof params.includeBots !== "boolean") {
    throw badRequest("Invalid includeBots");
  }
  const from =
    typeof params.from === "string" ? parseUtcDay(params.from) : undefined;
  if (!from) throw badRequest("Invalid from");

  return {
    creators,
    granularity: params.granularity,
    from,
    ...(repoIds ? { repoIds } : {}),
    // nobody signs in as a bot: filtering on it would only cost an index key
    includeBots: creators.of === "me" || params.includeBots,
  };
};

interface StatsScopeSources {
  mongoStores: MongoStores;
  paid: PaidAccounts;
}

interface ReadableAccounts {
  /** the user belongs to them and the paid features are enabled for them */
  readableIds: number[];
  /** the user belongs to them: the flag of any of them changes what is read */
  memberIds: number[];
}

/**
 * Stats are a paid feature. An account asked for by id is refused when it is
 * not enabled; without one, the accounts not enabled are left out.
 */
const requireReadableAccounts = async (
  { mongoStores, paid }: StatsScopeSources,
  accountId: number | null,
  user: AuthenticatedWsUser,
): Promise<ReadableAccounts> => {
  if (accountId === null) {
    const { accounts } = await requireAccounts(mongoStores, null, user);
    const memberIds = accounts.map((account) => account.accountId);
    const enabledIds = await paid.findEnabled(memberIds);
    return {
      memberIds,
      readableIds: memberIds.filter((id) => enabledIds.has(id)),
    };
  }

  const { account } = await requireAccount(mongoStores, accountId, user);
  const enabledIds = await paid.findEnabled([account.id]);
  if (!enabledIds.has(account.id)) {
    throw new ResourcesServerError(
      "FORBIDDEN",
      `Pull request stats need the paid features, which are not enabled for ${account.login}: contact ${paidFeaturesContactEmail}`,
    );
  }
  return { memberIds: [account.id], readableIds: [account.id] };
};

interface AuthorizedScope {
  scope: ResolvedPrStatsScope;
  memberAccountIds: readonly number[];
}

/**
 * Everything the pipelines are scoped by comes from here, and from who is
 * asking: the client only names an account and a team, never a person.
 */
const resolveScope = async (
  sources: StatsScopeSources,
  creators: PrStatsCreators,
  user: AuthenticatedWsUser,
): Promise<AuthorizedScope> => {
  const { readableIds: accountIds, memberIds: memberAccountIds } =
    await requireReadableAccounts(sources, creators.accountId, user);

  if (creators.of === "me") {
    return { scope: { accountIds, creatorIds: [user.id] }, memberAccountIds };
  }
  if (creators.of === "everyone") {
    return { scope: { accountIds }, memberAccountIds };
  }

  const { mongoStores } = sources;
  const { accountId, teamId } = creators;
  const team = await mongoStores.orgTeams.findOne({
    _id: teamId,
    "org.id": accountId,
  });
  if (!team) throw new ResourcesServerError("NOT_FOUND", "Unknown team");

  const members = await mongoStores.orgMembers.findAll({
    "org.id": accountId,
    "teams.id": teamId,
  });
  return {
    scope: { accountIds, creatorIds: members.map(({ user: { id } }) => id) },
    memberAccountIds,
  };
};

/**
 * `undefined`: nothing is in scope any more, a membership was lost, the paid
 * features were disabled or the team was deleted
 */
const toScopeUnlessLost = async (
  resolve: () => Promise<AuthorizedScope>,
): Promise<AuthorizedScope | undefined> => {
  try {
    return await resolve();
  } catch (error) {
    if (
      error instanceof ResourcesServerError &&
      (error.code === "FORBIDDEN" || error.code === "NOT_FOUND")
    ) {
      return undefined;
    }
    throw error;
  }
};

type PrsListener = Parameters<MongoStores["prs"]["subscribe"]>[0];
type PrsAction = Parameters<PrsListener>[0];

/** `all`: a resync, or a deletion relayed from the bot, which only carries a key */
const getConcernedAccountIds = (
  action: PrsAction,
): ReadonlySet<number> | "all" => {
  switch (action.type) {
    case "inserted":
      return new Set(action.next.map(({ account }) => account.id));
    case "deleted":
      return new Set(action.prev.map(({ account }) => account.id));
    case "updated":
      return new Set(
        action.changes.flatMap(([prev, next]) => [
          prev.account.id,
          next.account.id,
        ]),
      );
    case "changed":
      return action.next.length < action.keys.length
        ? "all"
        : new Set(action.next.map(({ account }) => account.id));
    case "resync":
    default:
      return "all";
  }
};

interface StatsReader<Item> {
  read: (options: ReadPrStatsOptions) => Promise<Item[]>;
  keyPath: string & keyof Item;
}

export interface StatsServiceDependencies {
  scopes: MembershipScopes;
  paid: PaidAccounts;
  readStats?: typeof readPrStats;
  readCycleTimes?: typeof readPrCycleTimes;
  now?: () => Date;
  settleMs?: number;
  minIntervalMs?: number;
}

export const createStatsService = (
  { mongoStores }: ResourcesContext,
  {
    scopes,
    paid,
    readStats = readPrStats,
    readCycleTimes = readPrCycleTimes,
    now = () => new Date(),
    settleMs = defaultSettleMs,
    minIntervalMs = defaultMinIntervalMs,
  }: StatsServiceDependencies,
): ServiceResource<StatsService, AuthenticatedWsUser> => {
  /** a live query of what `read` makes of the pull requests `params` ask for */
  const createStatsQuery = async <Item>(
    params: QueryPrStatsParams,
    loggedInUser: AuthenticatedWsUser | undefined,
    { read, keyPath }: StatsReader<Item>,
  ): Promise<Query<Item[], any>> => {
    const user = requireAuthenticatedUser(loggedInUser);
    const { creators, granularity, from, repoIds, includeBots } =
      parsePrStatsParams(params);
    const resolve = (): Promise<AuthorizedScope> =>
      resolveScope({ mongoStores, paid }, creators, user);

    // authorization first: what the user may not read is refused here, and
    // the scope it proved serves the first read
    let authorized: AuthorizedScope | undefined = await resolve();
    let watchedAccountIds: ReadonlySet<number> = new Set(
      authorized.scope.accountIds,
    );
    // kept when the scope is lost: the flag coming back has to wake the query
    let flagAccountIds = authorized.memberAccountIds;

    const takeScope = async (): Promise<ResolvedPrStatsScope | undefined> => {
      const resolved = authorized ?? (await toScopeUnlessLost(resolve));
      authorized = undefined;
      watchedAccountIds = new Set(resolved?.scope.accountIds);
      if (resolved) flagAccountIds = resolved.memberAccountIds;
      return resolved?.scope;
    };

    const toReadParams = (): PrStatsReadParams => ({
      granularity,
      // at each read: the range of a subscription left open follows the days
      from: clampPrStatsFrom({ from, granularity, now: now() }),
      ...(repoIds ? { repoIds } : {}),
      includeBots,
    });

    return createComputedQuery({
      keyPath,
      read: async () => {
        const scope = await takeScope();
        if (!scope || scope.accountIds.length === 0) return [];
        return read({ mongoStores, scope, params: toReadParams() });
      },
      live: {
        settleMs,
        minIntervalMs,
        watch: (rerun) => {
          const unsubscribePrs = mongoStores.prs.subscribe((action) => {
            const concerned = getConcernedAccountIds(action);
            const isConcerned =
              concerned === "all" ||
              [...concerned].some((id) => watchedAccountIds.has(id));
            if (isConcerned) rerun.soon();
          });
          // a team's members are read again at each read; the user's own
          // memberships and the paid flags decide what may be read at all,
          // so they rerun at once
          const unwatchScopes = scopes.watch(user, rerun.now);
          const unwatchPaid = paid.watch(() => flagAccountIds, rerun.now);
          return () => {
            unsubscribePrs();
            unwatchScopes();
            unwatchPaid();
          };
        },
      },
    });
  };

  return {
    queries: {
      queryPrStats: (params, loggedInUser) =>
        createStatsQuery(params, loggedInUser, {
          read: readStats,
          keyPath: "start",
        }),
      queryPrCycleTimes: (params, loggedInUser) =>
        createStatsQuery(params, loggedInUser, {
          read: readCycleTimes,
          keyPath: "step",
        }),
    },
    operations: {},
  };
};
