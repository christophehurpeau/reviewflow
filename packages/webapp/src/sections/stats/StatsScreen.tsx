import type {
  OrgSummary,
  OrgTeamOption,
  PrCycleTimes,
  PrReviewResults,
  PrStatsAccount,
  PrStatsCountDisplay,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsGranularity,
  PrStatsPoint,
  PrStatsView,
  PrSummary,
  QueryAccountRepositoriesParams,
  QueryOrgTeamsParams,
  QueryPrCycleTimesParams,
  QueryPrStatsParams,
  QueryStatsCalendarsParams,
  QueryWaitingPrsParams,
  RepositorySummary,
  ReviewLoad,
  StatsCalendar,
  UserSummary,
  WaitingPrs,
} from "@reviewflow/modules";
import {
  buildPrStatsAccounts,
  formatPrStatsTotalLabel,
  getPrStatsReach,
  getPrStatsShownOutcomes,
  getPrStatsViewGroup,
  prOutcomes,
  toPrCycleTimesSeries,
  toPrReviewResultsSeries,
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
import { PrReviewResultsChart } from "./PrReviewResultsChart.tsx";
import { PrStatsChart } from "./PrStatsChart.tsx";
import { ReviewLoadChart } from "./ReviewLoadChart.tsx";
import { StatsCalendarNote } from "./StatsCalendarNote.tsx";
import { StatsFilters } from "./StatsFilters.tsx";
import { WaitingPrsList } from "./WaitingPrsList.tsx";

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
  QueryPrCycleTimesParams
>;

export type PrReviewResultsResource = ResourceResult<
  PrReviewResults[],
  QueryPrStatsParams
>;

export type ReviewLoadResource = ResourceResult<
  ReviewLoad[],
  QueryPrStatsParams
>;

export type WaitingPrsResource = ResourceResult<
  WaitingPrs[],
  QueryWaitingPrsParams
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

/** what each view reads, only while it is the one shown */
export interface StatsReads {
  /** of the views counting pull requests */
  stats: StatsRead<PrStatsResource>;
  cycleTimes: StatsRead<PrCycleTimesResource>;
  reviewResults: StatsRead<PrReviewResultsResource>;
  reviewLoad: StatsRead<ReviewLoadResource>;
  waitingPrs: WaitingPrsResource;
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
  /** never read but for the views of the delays */
  calendars: ResourceResult<StatsCalendar[], QueryStatsCalendarsParams>;
  reads: StatsReads;
  now: Date;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onFiltersChange: (filters: PrStatsFilters) => void;
  onDisplayChange: (display: PrStatsDisplay) => void;
  onSelectPr: (pr: PrSummary) => void;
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
  countedAccounts: readonly PrStatsAccount[];
}

function StatsChart({
  stats: { resource, periods },
  display,
  countedAccounts,
}: StatsChartProps): ReactNode {
  const series =
    resource.fetched && periods
      ? toPrStatsSeries(resource.data, { ...display, ...periods })
      : undefined;

  return (
    <PrStatsChart
      series={series}
      outcomes={getPrStatsShownOutcomes(display)}
      // the bars of the opened view are already split, by outcome
      accounts={display.view === "merged" ? countedAccounts : undefined}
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

interface StatsReviewResultsProps {
  reviewResults: StatsRead<PrReviewResultsResource>;
}

function StatsReviewResults({
  reviewResults: { resource, periods },
}: StatsReviewResultsProps): ReactNode {
  const series =
    resource.fetched && periods
      ? toPrReviewResultsSeries(resource.data, periods)
      : undefined;

  return (
    <PrReviewResultsChart
      series={series}
      granularity={periods?.granularity ?? "week"}
      errorMessage={resource.error?.message}
      refreshing={resource.fetched ? resource.fetching : false}
    />
  );
}

interface StatsReviewLoadProps {
  reviewLoad: StatsRead<ReviewLoadResource>;
}

function StatsReviewLoad({
  reviewLoad: { resource, periods },
}: StatsReviewLoadProps): ReactNode {
  return (
    <ReviewLoadChart
      load={resource.data?.[0]}
      periods={resource.fetched ? periods : undefined}
      errorMessage={resource.error?.message}
      refreshing={resource.fetched ? resource.fetching : false}
    />
  );
}

interface StatsViewProps extends Pick<StatsScreenProps, "now" | "onSelectPr"> {
  reads: StatsReads;
  display: PrStatsDisplay;
  /** those the pull requests counted are from */
  countedAccounts: readonly PrStatsAccount[];
  currentUserLogin: string | undefined;
}

function StatsView({
  reads,
  display: { view, outcomes },
  countedAccounts,
  now,
  currentUserLogin,
  onSelectPr,
}: StatsViewProps): ReactNode {
  switch (view) {
    case "cycle":
      return <StatsCycleTimes cycleTimes={reads.cycleTimes} />;
    case "waiting":
      return (
        <WaitingPrsList
          waiting={reads.waitingPrs.data?.[0]}
          isRead={reads.waitingPrs.fetched}
          now={now}
          errorMessage={reads.waitingPrs.error?.message}
          refreshing={
            reads.waitingPrs.fetched ? reads.waitingPrs.fetching : false
          }
          currentUserLogin={currentUserLogin}
          onSelectPr={onSelectPr}
        />
      );
    case "load":
      return <StatsReviewLoad reviewLoad={reads.reviewLoad} />;
    case "results":
      return <StatsReviewResults reviewResults={reads.reviewResults} />;
    case "merged":
    case "opened":
    default:
      return (
        <StatsChart
          stats={reads.stats}
          display={{ view, outcomes }}
          countedAccounts={countedAccounts}
        />
      );
  }
}

const getShownResource = (
  { stats, cycleTimes, reviewResults, reviewLoad, waitingPrs }: StatsReads,
  view: PrStatsView,
) => {
  switch (view) {
    case "cycle":
      return cycleTimes.resource;
    case "waiting":
      return waitingPrs;
    case "load":
      return reviewLoad.resource;
    case "results":
      return reviewResults.resource;
    case "merged":
    case "opened":
    default:
      return stats.resource;
  }
};

export function StatsScreen({
  me,
  orgs,
  accountLogin,
  filters,
  display,
  teams,
  repositories,
  calendars,
  reads,
  now,
  onSelectAccountLogin,
  onFiltersChange,
  onDisplayChange,
  onSelectPr,
}: StatsScreenProps): ReactNode {
  return (
    <Screen
      title="Stats"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([
        me,
        orgs,
        getShownResource(reads, display.view),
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
                  {enabled &&
                  filters.workingDaysOnly &&
                  getPrStatsViewGroup(display.view) === "delays" ? (
                    <StatsCalendarNote
                      account={account}
                      calendars={calendars.data}
                    />
                  ) : null}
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
                      reads={reads}
                      display={display}
                      countedAccounts={
                        account
                          ? [account]
                          : accounts.filter(({ paidEnabled }) => paidEnabled)
                      }
                      now={now}
                      currentUserLogin={user?.login}
                      onSelectPr={onSelectPr}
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
