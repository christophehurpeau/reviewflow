import type { OrgSummary, OrgTeamOption } from "../orgs/Org.ts";
import type { RepositorySummary } from "../repositories/RepositoriesService.ts";
import type { UserSummary } from "../users/UsersService.ts";
import type { QueryPrStatsParams } from "./StatsService.ts";
import type { PrStatsFilters } from "./prStatsFilters.ts";
import { getPrStatsRangeFrom } from "./prStatsFilters.ts";
import { clampPrStatsFrom } from "./prStatsRange.ts";
import { toUtcDayString } from "./utcPeriods.ts";

export interface PrStatsAccount {
  id: number;
  login: string;
  /** stats are a paid feature: the server refuses an account without it */
  paidEnabled: boolean;
  /** an org has teams, the user's own account has none */
  isOrg: boolean;
}

export const buildPrStatsAccounts = (
  me: UserSummary | undefined,
  orgs: readonly OrgSummary[],
): PrStatsAccount[] => [
  ...(me?.installed
    ? [
        {
          id: me._id,
          login: me.login,
          paidEnabled: me.paidEnabled,
          isOrg: false,
        },
      ]
    : []),
  ...orgs.map((org) => ({
    id: org._id,
    login: org.login,
    paidEnabled: org.paidEnabled,
    isOrg: true,
  })),
];

export interface PrStatsReach {
  /** `undefined`: every account of the user */
  account: PrStatsAccount | undefined;
  /** the account selected can be read, or one of the user's accounts at least */
  enabled: boolean;
  /** the account selected when it is not enabled, otherwise those left out of the count */
  notEnabledLogins: string[];
}

/**
 * A login the user has no account for is dropped rather than kept pending, so
 * a stale link still shows something. An only account is the one selected:
 * there is nothing to choose, and its teams and repositories can be.
 */
export const getPrStatsReach = (
  accounts: readonly PrStatsAccount[],
  accountLogin: string | undefined,
): PrStatsReach => {
  const account =
    accounts.find(({ login }) => login === accountLogin) ??
    (accounts.length === 1 ? accounts[0] : undefined);

  if (account) {
    return {
      account,
      enabled: account.paidEnabled,
      notEnabledLogins: account.paidEnabled ? [] : [account.login],
    };
  }

  return {
    account: undefined,
    enabled: accounts.some(({ paidEnabled }) => paidEnabled),
    notEnabledLogins: accounts
      .filter(({ paidEnabled }) => !paidEnabled)
      .map(({ login }) => login),
  };
};

export interface ResolvePrStatsQueryOptions {
  account: PrStatsAccount | undefined;
  filters: PrStatsFilters;
  /** the teams of `account`; `undefined` while not read */
  teams: readonly OrgTeamOption[] | undefined;
  /** the repositories of `account`; `undefined` while not read */
  repositories: readonly Pick<RepositorySummary, "_id" | "name">[] | undefined;
  now: Date;
}

export interface ResolvedPrStatsQuery {
  /** `filters` less what does not apply to the account: what the controls show */
  filters: PrStatsFilters;
  /** the day the series starts on: the one `params.from` asks for */
  from: Date;
  /** `undefined`: a team or repositories are named, and the list they are in is not read yet */
  params: QueryPrStatsParams | undefined;
}

/**
 * The url names a team by slug and repositories by name, the query takes ids.
 * A team or a repository the account does not have is dropped, so a stale
 * link still shows something.
 */
export const resolvePrStatsQuery = ({
  account,
  filters,
  teams,
  repositories,
  now,
}: ResolvePrStatsQueryOptions): ResolvedPrStatsQuery => {
  const { granularity, range, includeBots, workingDaysOnly } = filters;
  const from = clampPrStatsFrom({
    from: getPrStatsRangeFrom(range, now),
    granularity,
    now,
  });
  const period = { granularity, from: toUtcDayString(from) };

  if (!account) {
    return {
      filters: {
        scope: "me",
        repos: [],
        granularity,
        range,
        includeBots,
        workingDaysOnly,
      },
      from,
      params: { accountId: null, scope: "me", includeBots, ...period },
    };
  }

  const asksForTeam = filters.scope === "team" && account.isOrg;
  const asksForRepos = filters.repos.length > 0;
  if ((asksForTeam && !teams) || (asksForRepos && !repositories)) {
    return { filters, from, params: undefined };
  }

  const team = asksForTeam
    ? teams?.find(({ slug }) => slug === filters.team)
    : undefined;
  const scope = filters.scope === "team" && !team ? "me" : filters.scope;
  const selectedRepositories = (repositories ?? []).filter(({ name }) =>
    filters.repos.includes(name),
  );

  return {
    filters: {
      scope,
      ...(team ? { team: team.slug } : {}),
      repos: selectedRepositories.map(({ name }) => name),
      granularity,
      range,
      includeBots,
      workingDaysOnly,
    },
    from,
    params: {
      accountId: account.id,
      scope,
      ...(team ? { teamId: team._id } : {}),
      ...(selectedRepositories.length > 0
        ? { repoIds: selectedRepositories.map(({ _id }) => _id) }
        : {}),
      includeBots,
      ...period,
    },
  };
};
