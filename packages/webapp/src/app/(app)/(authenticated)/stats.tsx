import type {
  OrgSummary,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsReach,
  QueryPrStatsParams,
  UserSummary,
} from "@reviewflow/modules";
import {
  buildPrStatsAccounts,
  getPrStatsReach,
  parsePrStatsDisplay,
  parsePrStatsFilters,
  prStatsFiltersForAccount,
  resolvePrStatsQuery,
  toPrStatsDisplayParams,
  toPrStatsFilterParams,
} from "@reviewflow/modules";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { Query, QueryParams } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import type { ResourceResult } from "react-liwi";
import { useResource } from "react-liwi";
import type {
  PrStatsPeriods,
  StatsRead,
} from "#/sections/stats/StatsScreen.tsx";
import { StatsScreen } from "#/sections/stats/StatsScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/** what the queries of an account are created with while skipped for want of one: never sent */
const noAccountId = 0;

/** what a stats query is created with while skipped: never sent, and refused if it were */
const unresolvedStatsParams: QueryPrStatsParams = {
  accountId: null,
  scope: "me",
  includeBots: false,
  granularity: "week",
  from: "",
};

/** a list that could not be read names nothing: what the url asks from it is dropped */
const listOf = <Item, Params extends QueryParams<Params>>(
  resource: ResourceResult<Item[], Params>,
): Item[] | undefined => {
  if (resource.fetched) return resource.data;
  return resource.initialError ? [] : undefined;
};

type AskedPeriods = Pick<PrStatsPeriods, "from" | "granularity">;

interface AnsweredItems<Item> {
  items: Item[];
  periods: AskedPeriods;
}

/**
 * react-liwi keeps the items of the previous params while the next read is on
 * its way: they have to stay drawn on the periods they were read for, not on
 * those asked next. New items are the answer to what is asked by then.
 */
const useAnsweredPeriods = <Item,>(
  items: Item[] | undefined,
  asked: AskedPeriods,
): AskedPeriods | undefined => {
  const [answered, setAnswered] = useState<AnsweredItems<Item>>();

  if (items && answered?.items !== items) {
    setAnswered({ items, periods: asked });
    return asked;
  }
  return items ? answered?.periods : undefined;
};

interface UseStatsReadOptions {
  /** `undefined`: nothing to read, no subscription is held */
  params: QueryPrStatsParams | undefined;
  asked: AskedPeriods;
  now: Date;
}

const useStatsRead = <Item,>(
  createQuery: (
    params: QueryPrStatsParams,
  ) => Query<Item[], QueryPrStatsParams>,
  { params, asked, now }: UseStatsReadOptions,
): StatsRead<ResourceResult<Item[], QueryPrStatsParams>> => {
  const resource = useResource(
    createQuery,
    {
      params: params ?? unresolvedStatsParams,
      subscribe: true,
      skip: !params,
    },
    [JSON.stringify(params)],
  );
  const answered = useAnsweredPeriods(resource.data, asked);
  return {
    resource,
    periods: params && answered ? { ...answered, to: now } : undefined,
  };
};

interface StatsAccountPageProps {
  me: ResourceResult<UserSummary | undefined, Record<string, never>>;
  orgs: ResourceResult<OrgSummary[], Record<string, never>>;
  /** `undefined`: the accounts are not read yet */
  reach: PrStatsReach | undefined;
  accountLogin: string | undefined;
  filters: PrStatsFilters;
  display: PrStatsDisplay;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onFiltersChange: (filters: PrStatsFilters) => void;
  onDisplayChange: (display: PrStatsDisplay) => void;
}

/**
 * Mounted anew for each account: react-liwi keeps what a query read while its
 * next params load, and the teams or repositories of the previous account
 * must never resolve what the url names in the next one.
 */
function StatsAccountPage({
  me,
  orgs,
  reach,
  accountLogin,
  filters,
  display,
  onSelectAccountLogin,
  onFiltersChange,
  onDisplayChange,
}: StatsAccountPageProps): ReactNode {
  const { orgsService, repositoriesService, statsService } =
    useReviewflowServices();
  const account = reach?.account;
  const accountId = account?.id ?? noAccountId;
  const readsAccount = reach?.enabled === true && account !== undefined;

  // read once: they only fill the choices, and a live subscription is a slot
  const teams = useResource(
    orgsService.queries.queryOrgTeams,
    { params: { orgId: accountId }, skip: !readsAccount || !account.isOrg },
    [accountId],
  );
  const repositories = useResource(
    repositoriesService.queries.queryAccountRepositories,
    { params: { accountId }, skip: !readsAccount },
    [accountId],
  );

  const now = new Date();
  const resolved = resolvePrStatsQuery({
    account,
    filters,
    teams: listOf(teams),
    repositories: listOf(repositories),
    now,
  });
  const params = reach?.enabled ? resolved.params : undefined;

  const asked = {
    granularity: resolved.filters.granularity,
    from: resolved.from,
  };
  const isCycleView = display.view === "cycle";
  const stats = useStatsRead(statsService.queries.queryPrStats, {
    params: isCycleView ? undefined : params,
    asked,
    now,
  });
  const cycleTimes = useStatsRead(statsService.queries.queryPrCycleTimes, {
    params: isCycleView ? params : undefined,
    asked,
    now,
  });

  return (
    <StatsScreen
      me={me}
      orgs={orgs}
      accountLogin={accountLogin}
      filters={resolved.filters}
      display={display}
      teams={teams}
      repositories={repositories}
      stats={stats}
      cycleTimes={cycleTimes}
      onSelectAccountLogin={onSelectAccountLogin}
      onFiltersChange={onFiltersChange}
      onDisplayChange={onDisplayChange}
    />
  );
}

export default function StatsPage(): ReactNode {
  const router = useRouter();
  const urlParams = useLocalSearchParams<{
    account?: string;
    scope?: string;
    team?: string;
    repo?: string[] | string;
    by?: string;
    range?: string;
    bots?: string;
    view?: string;
    outcome?: string[] | string;
  }>();
  const filters = parsePrStatsFilters(urlParams);
  const display = parsePrStatsDisplay(urlParams);
  const { orgsService, usersService } = useReviewflowServices();

  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const orgs = useResource(
    orgsService.queries.queryMyOrgs,
    { subscribe: true },
    [],
  );

  const reach =
    me.fetched && orgs.fetched
      ? getPrStatsReach(
          buildPrStatsAccounts(me.data, orgs.data),
          urlParams.account,
        )
      : undefined;

  return (
    <StatsAccountPage
      key={reach?.account?.id ?? "every-account"}
      me={me}
      orgs={orgs}
      reach={reach}
      accountLogin={urlParams.account}
      filters={filters}
      display={display}
      onSelectAccountLogin={(accountLogin) => {
        // Not `replace`, which mounts the screen anew: `setParams` merges
        // into the url, each filter no longer set being unset.
        router.setParams({
          account: accountLogin,
          ...toPrStatsFilterParams(
            prStatsFiltersForAccount(filters, accountLogin),
          ),
        });
      }}
      onFiltersChange={(nextFilters) => {
        router.setParams(toPrStatsFilterParams(nextFilters));
      }}
      onDisplayChange={(nextDisplay) => {
        router.setParams(toPrStatsDisplayParams(nextDisplay));
      }}
    />
  );
}
