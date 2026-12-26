import type {
  OrgSummary,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsReach,
  PrStatsView,
  QueryPrStatsParams,
  UserSummary,
} from "@reviewflow/modules";
import {
  buildPrStatsAccounts,
  getPrStatsReach,
  getPrStatsViewGroup,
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
import { usePullRequestOpener } from "#/sections/pull-request/usePullRequestOpener.ts";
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

interface UseStatsReadOptions<Params> {
  params: Params;
  /** nothing is read, and no subscription is held */
  skip: boolean;
  asked: AskedPeriods;
  now: Date;
}

const useStatsRead = <Item, Params extends QueryParams<Params>>(
  createQuery: (params: Params) => Query<Item[], Params>,
  { params, skip, asked, now }: UseStatsReadOptions<Params>,
): StatsRead<ResourceResult<Item[], Params>> => {
  const resource = useResource(
    createQuery,
    // typescript does not resolve the options of a generic `Params`
    { params, subscribe: true, skip } as Parameters<
      typeof useResource<Item[], Params>
    >[1],
    [JSON.stringify(params)],
  );
  const answered = useAnsweredPeriods(resource.data, asked);
  return {
    resource,
    periods: !skip && answered ? { ...answered, to: now } : undefined,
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
  const { openPullRequest } = usePullRequestOpener(me.data);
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
  const { workingDaysOnly } = resolved.filters;
  const isShown = (...views: PrStatsView[]): boolean =>
    params !== undefined && views.includes(display.view);
  const queryParams = params ?? unresolvedStatsParams;
  const { granularity, from, ...scopeParams } = queryParams;

  const stats = useStatsRead(statsService.queries.queryPrStats, {
    params: queryParams,
    skip: !isShown("merged", "opened"),
    asked,
    now,
  });
  const cycleTimes = useStatsRead(statsService.queries.queryPrCycleTimes, {
    params: { ...queryParams, workingDaysOnly },
    skip: !isShown("cycle"),
    asked,
    now,
  });
  const reviewResults = useStatsRead(
    statsService.queries.queryPrReviewResults,
    { params: queryParams, skip: !isShown("results"), asked, now },
  );
  const reviewLoad = useStatsRead(statsService.queries.queryReviewLoad, {
    params: queryParams,
    skip: !isShown("load"),
    asked,
    now,
  });
  const waitingParams = { ...scopeParams, workingDaysOnly };
  const waitingPrs = useResource(
    statsService.queries.queryWaitingPrs,
    { params: waitingParams, subscribe: true, skip: !isShown("waiting") },
    [JSON.stringify(waitingParams)],
  );
  const calendars = useResource(
    statsService.queries.queryStatsCalendars,
    {
      params: { accountId: account?.id ?? null },
      skip: !reach?.enabled || getPrStatsViewGroup(display.view) !== "delays",
    },
    [account?.id],
  );

  return (
    <StatsScreen
      me={me}
      orgs={orgs}
      accountLogin={accountLogin}
      filters={resolved.filters}
      display={display}
      teams={teams}
      repositories={repositories}
      calendars={calendars}
      reads={{ stats, cycleTimes, reviewResults, reviewLoad, waitingPrs }}
      now={now}
      onSelectAccountLogin={onSelectAccountLogin}
      onFiltersChange={onFiltersChange}
      onDisplayChange={onDisplayChange}
      onSelectPr={openPullRequest}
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
    days?: string;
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
