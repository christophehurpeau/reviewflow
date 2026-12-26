import type {
  OrgSummary,
  OrgTeamOption,
  PrCycleTimes,
  PrStatsCountDisplay,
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
  toPrCycleTimesSeries,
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
import { PrCycleTimesChart } from "./PrCycleTimesChart.tsx";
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

export type PrCycleTimesResource = ResourceResult<
  PrCycleTimes[],
  QueryPrStatsParams
>;

/** a resource, and what it was read for */
export interface StatsRead<Resource> {
  resource: Resource;
  /**
   * What the data was read for, which is not what the filters ask while the
   * next read is on its way. `undefined`: nothing is read for the selection
   * yet.
   */
  periods: PrStatsPeriods | undefined;
}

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
  /** read in the views counting pull requests only */
  stats: StatsRead<PrStatsResource>;
  /** read in the `cycle` view only */
  cycleTimes: StatsRead<PrCycleTimesResource>;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onFiltersChange: (filters: PrStatsFilters) => void;
  onDisplayChange: (display: PrStatsDisplay) => void;
}

const getEmptyTitle = ({ view, outcomes }: PrStatsCountDisplay): string => {
  if (view === "merged") return "No pull request merged";
  if (outcomes.length === 0) return "No outcome selected";
  return outcomes.length === prOutcomes.length
    ? "No pull request opened"
    : "No pull request with the outcomes selected";
};

interface StatsChartProps {
  stats: StatsRead<PrStatsResource>;
  display: PrStatsCountDisplay;
}

function StatsChart({
  stats: { resource, periods },
  display,
}: StatsChartProps): ReactNode {
  const series =
    resource.fetched && periods
      ? toPrStatsSeries(resource.data, { ...display, ...periods })
      : undefined;

  return (
    <PrStatsChart
      series={series}
      outcomes={getPrStatsShownOutcomes(display)}
      granularity={periods?.granularity ?? "week"}
      totalLabel={formatPrStatsTotalLabel(display)}
      emptyTitle={getEmptyTitle(display)}
      errorMessage={resource.error?.message}
      refreshing={resource.fetched ? resource.fetching : false}
    />
  );
}

interface StatsCycleTimesProps {
  cycleTimes: StatsRead<PrCycleTimesResource>;
}

function StatsCycleTimes({
  cycleTimes: { resource, periods },
}: StatsCycleTimesProps): ReactNode {
  const series =
    resource.fetched && periods
      ? toPrCycleTimesSeries(resource.data, periods)
      : undefined;

  return (
    <PrCycleTimesChart
      series={series}
      granularity={periods?.granularity ?? "week"}
      errorMessage={resource.error?.message}
      refreshing={resource.fetched ? resource.fetching : false}
    />
  );
}

type StatsViewProps = Pick<
  StatsScreenProps,
  "cycleTimes" | "display" | "stats"
>;

function StatsView({
  stats,
  cycleTimes,
  display: { view, outcomes },
}: StatsViewProps): ReactNode {
  return view === "cycle" ? (
    <StatsCycleTimes cycleTimes={cycleTimes} />
  ) : (
    <StatsChart stats={stats} display={{ view, outcomes }} />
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
  cycleTimes,
  onSelectAccountLogin,
  onFiltersChange,
  onDisplayChange,
}: StatsScreenProps): ReactNode {
  return (
    <Screen
      title="Stats"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([
        me,
        orgs,
        display.view === "cycle" ? cycleTimes.resource : stats.resource,
      ])}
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
                    <StatsView
                      stats={stats}
                      cycleTimes={cycleTimes}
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
