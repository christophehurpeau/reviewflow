import {
  createAccountDelayMeasure,
  findWaitingPrs,
  getPublicHolidaysName,
  prAccountOptionsOf,
  readMergedPrFacts,
  readPrAccountsOptions,
  readPrStats,
  readReviewLoad,
  readStatsAccounts,
  readWaitingPrs,
  toPrCycleTimes,
  toPrReviewResults,
  toPrSummary,
} from "@reviewflow/core";
import type {
  MeasureAccountDelay,
  MongoStores,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "@reviewflow/core";
import {
  clampPrStatsFrom,
  maxWaitingPrs,
  paidFeaturesContactEmail,
  parseUtcDay,
} from "@reviewflow/modules";
import type {
  PrStatsGranularity,
  PrStatsScope,
  PrStatsScopeParams,
  QueryPrStatsParams,
  StatsService,
  WaitingPrs,
  WorkingDaysParams,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import type { Query } from "liwi-store";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import type { ReadReadableRepositoryIds } from "../github/readableRepositories.ts";
import { createReadableRepositories } from "../github/readableRepositories.ts";
import { createComputedQuery } from "./computedQuery.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createKeyedQueue } from "./keyedQueue.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import type { PaidAccounts } from "./paidAccounts.ts";
import { githubIdSchema } from "./paramsSchemas.ts";
import {
  requireAccount,
  requireAccounts,
  requireAuthenticatedUser,
  requireOrgMember,
} from "./requireAuth.ts";
import { canSeeTeam } from "./visibleTeams.ts";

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

const scopeParamsSchema = z.object({
  accountId: githubIdSchema.nullable(),
  scope: z.enum(["account", "me", "team"]),
  teamId: githubIdSchema.optional(),
  repoIds: z.array(githubIdSchema).max(maxRepoIds).optional(),
  includeBots: z.boolean(),
});
const statsParamsSchema = scopeParamsSchema.extend({
  granularity: z.enum(granularities),
  from: z.string(),
});
const workingDaysShape = { workingDaysOnly: z.boolean() };

/* the params once checked: they come from the client, whatever their types say */

interface PrStatsScopeRequest {
  creators: PrStatsCreators;
  repoIds?: number[];
  includeBots: boolean;
}

interface PrStatsPeriodRequest {
  granularity: PrStatsGranularity;
  from: Date;
}

const statsScopes: Record<PrStatsCreators["of"], PrStatsScope> = {
  everyone: "account",
  me: "me",
  team: "team",
};

const badRequest = (message: string): ResourcesServerError =>
  new ResourcesServerError("BAD_REQUEST", message);

const parseCreators = ({
  accountId,
  scope,
  teamId,
}: PrStatsScopeParams): PrStatsCreators => {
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

const parseBoolean = (value: unknown, name: string): boolean => {
  if (typeof value !== "boolean") throw badRequest(`Invalid ${name}`);
  return value;
};

const parseScopeParams = (params: PrStatsScopeParams): PrStatsScopeRequest => {
  const creators = parseCreators(params);
  const repoIds = parseRepoIds(params.repoIds);
  return {
    creators,
    ...(repoIds ? { repoIds } : {}),
    includeBots: parseBoolean(params.includeBots, "includeBots"),
  };
};

const parsePeriodParams = (
  params: Pick<QueryPrStatsParams, "from" | "granularity">,
): PrStatsPeriodRequest => {
  if (!granularities.includes(params.granularity)) {
    throw badRequest("Invalid granularity");
  }
  const from =
    typeof params.from === "string" ? parseUtcDay(params.from) : undefined;
  if (!from) throw badRequest("Invalid from");
  return { granularity: params.granularity, from };
};

const parseWorkingDaysOnly = ({
  workingDaysOnly,
}: WorkingDaysParams): boolean =>
  parseBoolean(workingDaysOnly, "workingDaysOnly");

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

/** each is one or several aggregations over the pull requests of the scope */
const maxParallelReadsPerUser = 3;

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
  const membership = await requireOrgMember(mongoStores, accountId, user);
  if (!team || !(await canSeeTeam(team, membership))) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown team");
  }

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

/** a loop: as many dates as merged pull requests do not fit in the arguments of `Math.min` */
const findEarliest = (
  dates: readonly (Date | null | undefined)[],
  latest: Date,
): Date => {
  let earliest = latest;
  for (const date of dates) {
    if (date && date < earliest) earliest = date;
  }
  return earliest;
};

/** what a read is given: a scope it was proved the user may read */
interface StatsReadContext {
  user: AuthenticatedWsUser;
  scope: ResolvedPrStatsScope;
  now: Date;
}

interface StatsQueryOptions<Item> {
  loggedInUser: AuthenticatedWsUser | undefined;
  /** throws on params it refuses, before anything is read */
  parse: () => {
    creators: PrStatsCreators;
    read: (context: StatsReadContext) => Promise<Item[]>;
  };
  keyPath: string & keyof Item;
}

export interface StatsServiceDependencies {
  scopes: MembershipScopes;
  paid: PaidAccounts;
  readStats?: typeof readPrStats;
  readMergedPrs?: typeof readMergedPrFacts;
  readLoad?: typeof readReviewLoad;
  findWaiting?: typeof findWaitingPrs;
  readWaiting?: typeof readWaitingPrs;
  readReadableRepositoryIds?: ReadReadableRepositoryIds;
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
    readMergedPrs = readMergedPrFacts,
    readLoad = readReviewLoad,
    findWaiting = findWaitingPrs,
    readWaiting = readWaitingPrs,
    readReadableRepositoryIds = createReadableRepositories(),
    now = () => new Date(),
    settleMs = defaultSettleMs,
    minIntervalMs = defaultMinIntervalMs,
  }: StatsServiceDependencies,
): ServiceResource<StatsService, AuthenticatedWsUser> => {
  const readForUser = createKeyedQueue(maxParallelReadsPerUser);

  /** a live query of what `read` makes of the scope asked for */
  const createStatsQuery = async <Item>({
    loggedInUser,
    parse,
    keyPath,
  }: StatsQueryOptions<Item>): Promise<Query<Item[], any>> => {
    const user = requireAuthenticatedUser(loggedInUser);
    const { creators, read } = parse();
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

    return createComputedQuery({
      keyPath,
      read: async () => {
        const scope = await takeScope();
        if (!scope || scope.accountIds.length === 0) return [];
        return readForUser(user.id, () => read({ user, scope, now: now() }));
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

  interface PullRequestsRequest {
    creators: PrStatsCreators;
    granularity: PrStatsGranularity;
    toReadParams: (at: Date) => PrStatsReadParams;
  }

  const parsePullRequestsParams = (
    params: QueryPrStatsParams,
  ): PullRequestsRequest => {
    const { creators, repoIds, includeBots } = parseScopeParams(params);
    const { granularity, from } = parsePeriodParams(params);
    return {
      creators,
      granularity,
      toReadParams: (at) => ({
        granularity,
        // at each read: the range of a subscription left open follows the days
        from: clampPrStatsFrom({ from, granularity, now: at }),
        ...(repoIds ? { repoIds } : {}),
        // nobody signs in as a bot: filtering on it would only cost an index key
        includeBots: creators.of === "me" || includeBots,
      }),
    };
  };

  interface DelayMeasureOptions extends StatsReadContext {
    workingDaysOnly: boolean;
    /** what the measured delays start from */
    starts: readonly (Date | null | undefined)[];
  }

  const readDelayMeasure = async ({
    scope: { accountIds },
    now: to,
    workingDaysOnly,
    starts,
  }: DelayMeasureOptions): Promise<MeasureAccountDelay> =>
    createAccountDelayMeasure({
      accounts: workingDaysOnly
        ? await readStatsAccounts(mongoStores, accountIds)
        : [],
      workingDaysOnly,
      from: findEarliest(starts, to),
      to,
    });

  return {
    paramsSchemas: {
      queries: {
        queryPrStats: statsParamsSchema,
        queryPrCycleTimes: statsParamsSchema.extend(workingDaysShape),
        queryPrReviewResults: statsParamsSchema,
        queryReviewLoad: statsParamsSchema,
        queryWaitingPrs: scopeParamsSchema.extend(workingDaysShape),
        queryStatsCalendars: z.object({ accountId: githubIdSchema.nullable() }),
      },
    },
    queries: {
      queryPrStats: (params, loggedInUser) =>
        createStatsQuery({
          loggedInUser,
          keyPath: "start",
          parse: () => {
            const { creators, toReadParams } = parsePullRequestsParams(params);
            return {
              creators,
              read: ({ scope, now: at }) =>
                readStats({ mongoStores, scope, params: toReadParams(at) }),
            };
          },
        }),

      queryPrCycleTimes: (params, loggedInUser) =>
        createStatsQuery({
          loggedInUser,
          keyPath: "step",
          parse: () => {
            const { creators, granularity, toReadParams } =
              parsePullRequestsParams(params);
            const workingDaysOnly = parseWorkingDaysOnly(params);
            return {
              creators,
              read: async (context) => {
                const mergedPrs = await readMergedPrs({
                  mongoStores,
                  scope: context.scope,
                  params: toReadParams(context.now),
                });
                return toPrCycleTimes(mergedPrs, {
                  granularity,
                  measureDelay: await readDelayMeasure({
                    ...context,
                    workingDaysOnly,
                    starts: mergedPrs.map(({ readyAt }) => readyAt),
                  }),
                });
              },
            };
          },
        }),

      queryPrReviewResults: (params, loggedInUser) =>
        createStatsQuery({
          loggedInUser,
          keyPath: "result",
          parse: () => {
            const { creators, granularity, toReadParams } =
              parsePullRequestsParams(params);
            return {
              creators,
              read: async ({ scope, now: at }) =>
                toPrReviewResults(
                  await readMergedPrs({
                    mongoStores,
                    scope,
                    params: toReadParams(at),
                  }),
                  granularity,
                ),
            };
          },
        }),

      queryReviewLoad: (params, loggedInUser) =>
        createStatsQuery({
          loggedInUser,
          keyPath: "scope",
          parse: () => {
            const { creators, toReadParams } = parsePullRequestsParams(params);
            // the scope is the reviewers here: the user may review a bot's
            const { includeBots } = parseScopeParams(params);
            return {
              creators,
              read: async ({ user, scope, now: at }) => {
                const accounts = await readStatsAccounts(
                  mongoStores,
                  scope.accountIds,
                );
                return [
                  await readLoad({
                    mongoStores,
                    scope,
                    params: { ...toReadParams(at), includeBots },
                    statsScope: statsScopes[creators.of],
                    viewerId: user.id,
                    botUserIds: accounts.flatMap(
                      ({ botUserIds }) => botUserIds,
                    ),
                  }),
                ];
              },
            };
          },
        }),

      queryWaitingPrs: (params, loggedInUser) =>
        createStatsQuery<WaitingPrs>({
          loggedInUser,
          keyPath: "scope",
          parse: () => {
            const { creators, repoIds, includeBots } = parseScopeParams(params);
            const workingDaysOnly = parseWorkingDaysOnly(params);
            return {
              creators,
              read: async (context) => {
                const { scope, user, now: at } = context;
                const waiting = await findWaiting({
                  mongoStores,
                  scope,
                  params: {
                    ...(repoIds ? { repoIds } : {}),
                    includeBots: creators.of === "me" || includeBots,
                  },
                });
                // belonging to an org is not reading each of its repositories
                const readableIds =
                  creators.of === "me"
                    ? undefined
                    : await readReadableRepositoryIds(
                        user,
                        waiting.map(({ account, repo }) => ({
                          id: repo.id,
                          owner: account.login,
                          name: repo.name,
                        })),
                      );
                const readable = readableIds
                  ? waiting.filter(({ repo }) => readableIds.has(repo.id))
                  : waiting;
                const listed = await readWaiting(
                  mongoStores,
                  readable.slice(0, maxWaitingPrs).map(({ _id }) => _id),
                );
                const [accountsOptions, measureDelay] = await Promise.all([
                  readPrAccountsOptions(mongoStores, [...scope.accountIds]),
                  readDelayMeasure({
                    ...context,
                    workingDaysOnly,
                    starts: listed.map(({ flowDates }) => flowDates.readyAt),
                  }),
                ]);
                return [
                  {
                    scope: statsScopes[creators.of],
                    prs: listed.map((pr) => {
                      const { readyAt } = pr.flowDates;
                      return {
                        ...toPrSummary(
                          pr,
                          prAccountOptionsOf(accountsOptions, pr.account.id),
                        ),
                        readyAt,
                        daysOffMs:
                          at.getTime() -
                          readyAt.getTime() -
                          measureDelay(pr.account.id, readyAt, at),
                      };
                    }),
                    total: waiting.length,
                    notReadable: waiting.length - readable.length,
                  },
                ];
              },
            };
          },
        }),

      queryStatsCalendars: async ({ accountId }, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        if (accountId !== null && !Number.isInteger(accountId)) {
          throw badRequest("Invalid accountId");
        }
        const { accounts } = await requireAccounts(
          mongoStores,
          accountId,
          user,
        );
        return createComputedQuery({
          keyPath: "accountId",
          read: async () => {
            const statsAccounts = await readStatsAccounts(
              mongoStores,
              accounts.map((account) => account.accountId),
            );
            return statsAccounts.map(({ accountId: id, publicHolidays }) => ({
              accountId: id,
              ...(publicHolidays
                ? { publicHolidaysOf: getPublicHolidaysName(publicHolidays) }
                : {}),
            }));
          },
        });
      },
    },
    operations: {},
  };
};
