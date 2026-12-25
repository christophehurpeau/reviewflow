import type {
  OrgSummary,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsPoint,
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
import type { QueryParams } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import type { ResourceResult } from "react-liwi";
import { useResource } from "react-liwi";
import type { PrStatsPeriods } from "#/sections/stats/StatsScreen.tsx";
import { StatsScreen } from "#/sections/stats/StatsScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

/** what the queries of an account are created with while skipped for want of one: never sent */
const noAccountId = 0;

/** what the stats query is created with while skipped: never sent, and refused if it were */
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

interface AnsweredPoints {
  points: PrStatsPoint[];
  periods: AskedPeriods;
}

/**
 * react-liwi keeps the points of the previous params while the next read is
 * on its way: they have to stay drawn on the periods they were read for, not
 * on those asked next. New points are the answer to what is asked by then.
 */
const useAnsweredPeriods = (
  points: PrStatsPoint[] | undefined,
  asked: AskedPeriods,
): AskedPeriods | undefined => {
  const [answered, setAnswered] = useState<AnsweredPoints>();

  if (points && answered?.points !== points) {
    setAnswered({ points, periods: asked });
    return asked;
  }
  return points ? answered?.periods : undefined;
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

  const stats = useResource(
    statsService.queries.queryPrStats,
    {
      params: params ?? unresolvedStatsParams,
      subscribe: true,
      skip: !params,
    },
    [JSON.stringify(params)],
  );
  const answered = useAnsweredPeriods(stats.data, {
    granularity: resolved.filters.granularity,
    from: resolved.from,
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
      periods={params && answered ? { ...answered, to: now } : undefined}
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
