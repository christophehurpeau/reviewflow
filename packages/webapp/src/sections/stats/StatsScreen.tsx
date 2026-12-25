import type {
  OrgSummary,
  OrgTeamOption,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsGranularity,
  PrStatsPoint,
  QueryAccountRepositoriesParams,
  QueryOrgTeamsParams,
  QueryPrStatsParams,
  RepositorySummary,
  UserSummary,
} from "@reviewflow/modules";
import {
  buildPrStatsAccounts,
  formatPrStatsTotalLabel,
  getPrStatsReach,
  getPrStatsShownOutcomes,
  prOutcomes,
  toPrStatsSeries,
} from "@reviewflow/modules";
import { ErrorMessage, ExternalLinkButton, InfoMessage, View } from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { NotEnabledMessage } from "#/components/not-enabled-message.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { formatLogins } from "#/formatLogins.ts";
import { reviewflowName } from "#/reviewflowName.ts";
import { getScreenLiveUpdatesPausedBy } from "#/services/getScreenLiveUpdatesPausedBy.ts";
import { PrStatsChart } from "./PrStatsChart.tsx";
import { StatsFilters } from "./StatsFilters.tsx";

const installUrl = `https://github.com/apps/${reviewflowName}/installations/new`;

export interface PrStatsPeriods {
  granularity: PrStatsGranularity;
  /** the day the series starts on */
  from: Date;
  /** the day it ends on: today */
  to: Date;
}

export type PrStatsResource = ResourceResult<
  PrStatsPoint[],
  QueryPrStatsParams
>;

interface StatsScreenProps {
  me: ResourceResult<UserSummary | undefined, Record<string, never>>;
  orgs: ResourceResult<OrgSummary[], Record<string, never>>;
  /** as in the url: a login the user has no account for selects none */
  accountLogin: string | undefined;
  /** what the url asks for, less what does not apply to the account */
  filters: PrStatsFilters;
  display: PrStatsDisplay;
  /** of the account selected: never read for the user's own, nor without one */
  teams: ResourceResult<OrgTeamOption[], QueryOrgTeamsParams>;
  /** of the account selected: never read without one */
  repositories: ResourceResult<
    RepositorySummary[],
    QueryAccountRepositoriesParams
  >;
  stats: PrStatsResource;
  /**
   * What the points of `stats` were read for, which is not what `filters` asks
   * while the next read is on its way. `undefined`: nothing is read for the
   * selection yet.
   */
  periods: PrStatsPeriods | undefined;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onFiltersChange: (filters: PrStatsFilters) => void;
  onDisplayChange: (display: PrStatsDisplay) => void;
}

const getEmptyTitle = ({ view, outcomes }: PrStatsDisplay): string => {
  if (view === "merged") return "No pull request merged";
  if (outcomes.length === 0) return "No outcome selected";
  return outcomes.length === prOutcomes.length
    ? "No pull request opened"
    : "No pull request with the outcomes selected";
};

interface StatsChartProps {
  stats: PrStatsResource;
  periods: PrStatsPeriods | undefined;
  display: PrStatsDisplay;
}

function StatsChart({ stats, periods, display }: StatsChartProps): ReactNode {
  const series =
    stats.fetched && periods
      ? toPrStatsSeries(stats.data, { ...display, ...periods })
      : undefined;

  return (
    <PrStatsChart
      series={series}
      outcomes={getPrStatsShownOutcomes(display)}
      granularity={periods?.granularity ?? "week"}
      totalLabel={formatPrStatsTotalLabel(display)}
      emptyTitle={getEmptyTitle(display)}
      errorMessage={stats.error?.message}
      refreshing={stats.fetched ? stats.fetching : false}
    />
  );
}

export function StatsScreen({
  me,
  orgs,
  accountLogin,
  filters,
  display,
  teams,
  repositories,
  stats,
  periods,
  onSelectAccountLogin,
  onFiltersChange,
  onDisplayChange,
}: StatsScreenProps): ReactNode {
  return (
    <Screen
      title="Stats"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([me, orgs, stats])}
    >
      <ResourceView resource={me}>
        {(user) => (
          <ResourceView resource={orgs}>
            {(orgList) => {
              const accounts = buildPrStatsAccounts(user, orgList);

              if (accounts.length === 0) {
                return (
                  <View className="gap-m md:max-w-[560px]">
                    <InfoMessage>
                      Nothing installed yet. Install reviewflow on your github
                      account or organization to see your stats here.
                    </InfoMessage>
                    <View className="flex-row">
                      <ExternalLinkButton
                        href={installUrl}
                        text={`Install ${reviewflowName}`}
                      />
                    </View>
                  </View>
                );
              }

              const { account, enabled, notEnabledLogins } = getPrStatsReach(
                accounts,
                accountLogin,
              );
              const listError = teams.error ?? repositories.error;

              return (
                <View className="gap-l">
                  <StatsFilters
                    accounts={accounts}
                    account={account}
                    enabled={enabled}
                    filters={filters}
                    display={display}
                    teams={teams.fetched ? teams.data : []}
                    repositories={
                      repositories.fetched
                        ? repositories.data.map(({ name }) => name)
                        : []
                    }
                    onSelectAccountLogin={onSelectAccountLogin}
                    onFiltersChange={onFiltersChange}
                    onDisplayChange={onDisplayChange}
                  />
                  {notEnabledLogins.length > 0 ? (
                    <NotEnabledMessage>
                      {`Pull request stats are not enabled for ${formatLogins(notEnabledLogins)}.`}
                    </NotEnabledMessage>
                  ) : null}
                  {enabled && listError ? (
                    <ErrorMessage>{listError.message}</ErrorMessage>
                  ) : null}
                  {enabled ? (
                    <StatsChart
                      stats={stats}
                      periods={periods}
                      display={display}
                    />
                  ) : null}
                </View>
              );
            }}
          </ResourceView>
        )}
      </ResourceView>
    </Screen>
  );
}
