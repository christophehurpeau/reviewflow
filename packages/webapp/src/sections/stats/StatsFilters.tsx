import type {
  OrgTeamOption,
  PrStatsAccount,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsRange,
  PrStatsView,
} from "@reviewflow/modules";
import {
  getPrStatsGroupView,
  getPrStatsViewGroup,
  isPrStatsPerDayAvailable,
  isPrStatsPerWeekAvailable,
  isPrStatsViewOverTime,
  parsePrStatsView,
  prStatsFiltersForRange,
  prStatsViewsByGroup,
  selectPrOutcomes,
} from "@reviewflow/modules";
import {
  Checkbox,
  CheckboxGroup,
  Menu,
  MenuItem,
  Separator,
  Tab,
  Tabs,
  Text,
  View,
} from "alouette";
import { CalendarBlankRegularIcon } from "alouette-icons/phosphor-icons/CalendarBlank";
import { CalendarXRegularIcon } from "alouette-icons/phosphor-icons/CalendarX";
import { RobotRegularIcon } from "alouette-icons/phosphor-icons/Robot";
import { UsersRegularIcon } from "alouette-icons/phosphor-icons/Users";
import type { ReactNode } from "react";
import { CompactFilterChip } from "#/components/compact-filter-chip.tsx";
import { PrsAccountFilter } from "#/sections/prs/PrsAccountFilter.tsx";
import { StatsRepositoriesFilter } from "./StatsRepositoriesFilter.tsx";

const rangeLabels: Record<PrStatsRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "6m": "Last 6 months",
  "12m": "Last 12 months",
};

interface StatsRangeMenuItemProps {
  range: PrStatsRange;
  selected: PrStatsRange;
  onRangeChange: (range: PrStatsRange) => void;
}

function StatsRangeMenuItem({
  range,
  selected,
  onRangeChange,
}: StatsRangeMenuItemProps): ReactNode {
  return (
    <MenuItem
      label={rangeLabels[range]}
      checked={range === selected}
      onPress={() => {
        onRangeChange(range);
      }}
    />
  );
}

interface StatsRangeFilterProps {
  range: PrStatsRange;
  onRangeChange: (range: PrStatsRange) => void;
}

function StatsRangeFilter({
  range,
  onRangeChange,
}: StatsRangeFilterProps): ReactNode {
  return (
    <Menu
      label="Range"
      align="start"
      render={(triggerProps) => (
        <CompactFilterChip
          {...triggerProps}
          label="Range"
          // always set: every range leaves out what is older
          value={rangeLabels[range]}
          placeholder={rangeLabels[range]}
          icon={<CalendarBlankRegularIcon />}
        />
      )}
    >
      <StatsRangeMenuItem
        range="7d"
        selected={range}
        onRangeChange={onRangeChange}
      />
      <StatsRangeMenuItem
        range="30d"
        selected={range}
        onRangeChange={onRangeChange}
      />
      <StatsRangeMenuItem
        range="90d"
        selected={range}
        onRangeChange={onRangeChange}
      />
      <StatsRangeMenuItem
        range="6m"
        selected={range}
        onRangeChange={onRangeChange}
      />
      <StatsRangeMenuItem
        range="12m"
        selected={range}
        onRangeChange={onRangeChange}
      />
    </Menu>
  );
}

interface ScopeLabels {
  label: string;
  mine: string;
}

const authorLabels: ScopeLabels = {
  label: "Authors",
  mine: "My pull requests",
};
/** the people of the scope are those who review there */
const reviewerLabels: ScopeLabels = { label: "Reviewers", mine: "My reviews" };

const everyoneLabel = "Everyone";

interface StatsScopeFilterProps {
  view: PrStatsView;
  filters: PrStatsFilters;
  teams: readonly OrgTeamOption[];
  /** why nobody else can be chosen */
  disabledReason: string | undefined;
  onFiltersChange: (filters: PrStatsFilters) => void;
}

function StatsScopeFilter({
  view,
  filters,
  teams,
  disabledReason,
  onFiltersChange,
}: StatsScopeFilterProps): ReactNode {
  const { label, mine } = view === "load" ? reviewerLabels : authorLabels;
  const selectedLabel = ((): string | undefined => {
    // the only scope that filters nothing out, though not the default one
    if (filters.scope === "account") return undefined;
    if (filters.scope === "me") return mine;
    return teams.find(({ slug }) => slug === filters.team)?.name ?? "Team";
  })();

  return (
    <Menu
      label={label}
      align="start"
      render={(triggerProps) => (
        <CompactFilterChip
          {...triggerProps}
          label={label}
          value={selectedLabel}
          placeholder={everyoneLabel}
          icon={<UsersRegularIcon />}
          disabledReason={disabledReason}
        />
      )}
    >
      <MenuItem
        label={mine}
        checked={filters.scope === "me"}
        onPress={() => {
          onFiltersChange({ ...filters, scope: "me", team: undefined });
        }}
      />
      <MenuItem
        label={everyoneLabel}
        checked={filters.scope === "account"}
        onPress={() => {
          onFiltersChange({ ...filters, scope: "account", team: undefined });
        }}
      />
      {teams.length > 0 ? <Separator /> : null}
      {teams.map((team) => (
        <MenuItem
          key={team._id}
          label={team.name}
          checked={filters.scope === "team" && filters.team === team.slug}
          onPress={() => {
            onFiltersChange({ ...filters, scope: "team", team: team.slug });
          }}
        />
      ))}
    </Menu>
  );
}

const botsExcludedLabel = "Excluded";
const botsIncludedLabel = "Included";

interface StatsBotsFilterProps {
  includeBots: boolean;
  onIncludeBotsChange: (includeBots: boolean) => void;
}

function StatsBotsFilter({
  includeBots,
  onIncludeBotsChange,
}: StatsBotsFilterProps): ReactNode {
  return (
    <Menu
      label="Bots"
      align="start"
      render={(triggerProps) => (
        <CompactFilterChip
          {...triggerProps}
          label="Bots"
          value={includeBots ? undefined : botsExcludedLabel}
          placeholder={botsIncludedLabel}
          icon={<RobotRegularIcon />}
        />
      )}
    >
      <MenuItem
        label={botsExcludedLabel}
        checked={!includeBots}
        onPress={() => {
          onIncludeBotsChange(false);
        }}
      />
      <MenuItem
        label={botsIncludedLabel}
        checked={includeBots}
        onPress={() => {
          onIncludeBotsChange(true);
        }}
      />
    </Menu>
  );
}

const daysOffLeftOutLabel = "Left out";
const daysOffCountedLabel = "Counted";

interface StatsDaysOffFilterProps {
  workingDaysOnly: boolean;
  onWorkingDaysOnlyChange: (workingDaysOnly: boolean) => void;
}

function StatsDaysOffFilter({
  workingDaysOnly,
  onWorkingDaysOnlyChange,
}: StatsDaysOffFilterProps): ReactNode {
  return (
    <Menu
      label="Days off"
      align="start"
      render={(triggerProps) => (
        <CompactFilterChip
          {...triggerProps}
          label="Days off"
          value={workingDaysOnly ? daysOffLeftOutLabel : undefined}
          placeholder={daysOffCountedLabel}
          icon={<CalendarXRegularIcon />}
        />
      )}
    >
      <MenuItem
        label={daysOffLeftOutLabel}
        checked={workingDaysOnly}
        onPress={() => {
          onWorkingDaysOnlyChange(true);
        }}
      />
      <MenuItem
        label={daysOffCountedLabel}
        checked={!workingDaysOnly}
        onPress={() => {
          onWorkingDaysOnlyChange(false);
        }}
      />
    </Menu>
  );
}

const viewLabels: Record<PrStatsView, string> = {
  merged: "Merged",
  opened: "Opened",
  cycle: "Cycle time",
  waiting: "Waiting now",
  load: "Load",
  results: "Results",
};

interface StatsViewTabsProps {
  view: PrStatsView;
  onViewChange: (view: PrStatsView) => void;
}

/** Two rows of tabs rather than one of six, which no phone is wide enough for. */
function StatsViewTabs({ view, onViewChange }: StatsViewTabsProps): ReactNode {
  const group = getPrStatsViewGroup(view);

  return (
    <>
      <Tabs
        aria-label="Stats"
        value={group}
        onValueChange={(next) => {
          onViewChange(getPrStatsGroupView(next));
        }}
      >
        <Tab value="volume" label="Volume" />
        <Tab value="delays" label="Delays" />
        <Tab value="reviews" label="Reviews" />
      </Tabs>
      <Tabs
        // the views are others in each group
        key={group}
        aria-label="View"
        value={view}
        onValueChange={(next) => {
          onViewChange(parsePrStatsView(next));
        }}
      >
        {prStatsViewsByGroup[group].map((each) => (
          <Tab key={each} value={each} label={viewLabels[each]} />
        ))}
      </Tabs>
    </>
  );
}

interface StatsFiltersProps {
  accounts: PrStatsAccount[];
  /** `undefined`: every account of the user */
  account: PrStatsAccount | undefined;
  /** stats can be read for the selection; otherwise only the account can be changed */
  enabled: boolean;
  filters: PrStatsFilters;
  display: PrStatsDisplay;
  /** of `account`: none for the user's own account, and while not read */
  teams: readonly OrgTeamOption[];
  /** names of the repositories of `account`: none while not read */
  repositories: readonly string[];
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onFiltersChange: (filters: PrStatsFilters) => void;
  onDisplayChange: (display: PrStatsDisplay) => void;
}

export function StatsFilters({
  accounts,
  account,
  enabled,
  filters,
  display,
  teams,
  repositories,
  onSelectAccountLogin,
  onFiltersChange,
  onDisplayChange,
}: StatsFiltersProps): ReactNode {
  const accountFilter = (
    <PrsAccountFilter
      accounts={accounts}
      selectedAccountLogin={account?.login}
      onSelectAccountLogin={onSelectAccountLogin}
    />
  );

  if (!enabled) {
    return accounts.length > 1 ? (
      <View className="flex-row">{accountFilter}</View>
    ) : null;
  }

  const perDayAvailable = isPrStatsPerDayAvailable(filters.range);
  const perWeekAvailable = isPrStatsPerWeekAvailable(filters.range);
  const { view } = display;
  const isOverTime = isPrStatsViewOverTime(view);
  const isOfDelays = getPrStatsViewGroup(view) === "delays";
  // the user's own pull requests are not a bot's, those they review can be
  const canBeOfBots = filters.scope !== "me" || view === "load";

  return (
    <View className="gap-sm">
      <View className="flex-row flex-wrap items-center gap-sm">
        <StatsViewTabs
          view={view}
          onViewChange={(next) => {
            onDisplayChange({ ...display, view: next });
          }}
        />
        {isOverTime ? (
          <Tabs
            aria-label="Period"
            value={filters.granularity}
            onValueChange={(next) => {
              onFiltersChange({
                ...filters,
                granularity: next === "day" ? "day" : "week",
              });
            }}
          >
            <Tab value="week" label="Per week" disabled={!perWeekAvailable} />
            <Tab value="day" label="Per day" disabled={!perDayAvailable} />
          </Tabs>
        ) : null}
        {perDayAvailable || !isOverTime ? null : (
          <Text className="text-sm text-muted">
            Per day is available up to 90 days.
          </Text>
        )}
        {perWeekAvailable || !isOverTime ? null : (
          <Text className="text-sm text-muted">
            Per week is available from 30 days.
          </Text>
        )}
      </View>
      <View className="flex-row flex-wrap items-center gap-xs">
        {isOverTime ? (
          <StatsRangeFilter
            range={filters.range}
            onRangeChange={(range) => {
              onFiltersChange(prStatsFiltersForRange(filters, range));
            }}
          />
        ) : null}
        {accountFilter}
        <StatsScopeFilter
          view={view}
          filters={filters}
          teams={teams}
          disabledReason={
            account ? undefined : "Select an account to see a team or everyone"
          }
          onFiltersChange={onFiltersChange}
        />
        {account ? (
          <StatsRepositoriesFilter
            repositories={repositories}
            selected={filters.repos}
            onSelectedChange={(repos) => {
              onFiltersChange({ ...filters, repos });
            }}
          />
        ) : null}
        {canBeOfBots ? (
          <StatsBotsFilter
            includeBots={filters.includeBots}
            onIncludeBotsChange={(includeBots) => {
              onFiltersChange({ ...filters, includeBots });
            }}
          />
        ) : null}
        {isOfDelays ? (
          <StatsDaysOffFilter
            workingDaysOnly={filters.workingDaysOnly}
            onWorkingDaysOnlyChange={(workingDaysOnly) => {
              onFiltersChange({ ...filters, workingDaysOnly });
            }}
          />
        ) : null}
      </View>
      {view === "opened" ? (
        <CheckboxGroup
          aria-label="Outcomes"
          className="flex-row flex-wrap gap-x-m"
          values={display.outcomes}
          onValuesChange={(values) => {
            onDisplayChange({ ...display, outcomes: selectPrOutcomes(values) });
          }}
        >
          <Checkbox value="merged" label="Merged" />
          <Checkbox value="closed" label="Closed" />
          <Checkbox value="open" label="Open" />
        </CheckboxGroup>
      ) : null}
    </View>
  );
}
