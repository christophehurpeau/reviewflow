import type {
  OrgTeamOption,
  PrStatsAccount,
  PrStatsDisplay,
  PrStatsFilters,
  PrStatsRange,
} from "@reviewflow/modules";
import {
  defaultPrStatsRange,
  isPrStatsPerDayAvailable,
  prStatsFiltersForRange,
  selectPrOutcomes,
} from "@reviewflow/modules";
import {
  Button,
  Checkbox,
  CheckboxGroup,
  Menu,
  MenuItem,
  Separator,
  Switch,
  Tab,
  Tabs,
  Text,
  View,
} from "alouette";
import { CalendarBlankRegularIcon } from "alouette-icons/phosphor-icons/CalendarBlank";
import { UsersRegularIcon } from "alouette-icons/phosphor-icons/Users";
import type { ReactNode } from "react";
import { PrsAccountFilter } from "#/sections/prs/PrsAccountFilter.tsx";
import { StatsRepositoriesFilter } from "./StatsRepositoriesFilter.tsx";

const includeBotsLabelId = "stats-include-bots-label";

const rangeLabels: Record<PrStatsRange, string> = {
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
        <Button
          text={rangeLabels[range]}
          icon={<CalendarBlankRegularIcon />}
          size="sm"
          variant={range === defaultPrStatsRange ? "outlined" : "tonal"}
          accent={range === defaultPrStatsRange ? "neutral" : "brand"}
          {...triggerProps}
        />
      )}
    >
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

const myPrsLabel = "My pull requests";
const everyoneLabel = "Everyone";

interface StatsScopeFilterProps {
  filters: PrStatsFilters;
  teams: readonly OrgTeamOption[];
  onFiltersChange: (filters: PrStatsFilters) => void;
}

function StatsScopeFilter({
  filters,
  teams,
  onFiltersChange,
}: StatsScopeFilterProps): ReactNode {
  const pillText = ((): string => {
    if (filters.scope === "me") return myPrsLabel;
    if (filters.scope === "account") return everyoneLabel;
    return teams.find(({ slug }) => slug === filters.team)?.name ?? "Team";
  })();

  return (
    <Menu
      label="Authors"
      align="start"
      render={(triggerProps) => (
        <Button
          text={pillText}
          icon={<UsersRegularIcon />}
          size="sm"
          variant={filters.scope === "me" ? "outlined" : "tonal"}
          accent={filters.scope === "me" ? "neutral" : "brand"}
          {...triggerProps}
        />
      )}
    >
      <MenuItem
        label={myPrsLabel}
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
  /** opens no query: it changes what is shown of the points read */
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

  return (
    <View className="gap-sm">
      <View className="flex-row flex-wrap items-center gap-sm">
        <Tabs
          aria-label="View"
          value={display.view}
          onValueChange={(next) => {
            onDisplayChange({
              ...display,
              view: next === "opened" ? "opened" : "merged",
            });
          }}
        >
          <Tab value="merged" label="Merged" />
          <Tab value="opened" label="Opened" />
        </Tabs>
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
          <Tab value="week" label="Per week" />
          <Tab value="day" label="Per day" disabled={!perDayAvailable} />
        </Tabs>
        {perDayAvailable ? null : (
          <Text className="text-sm text-muted">
            Per day is available up to 90 days.
          </Text>
        )}
      </View>
      <View className="flex-row flex-wrap items-center gap-xs">
        <StatsRangeFilter
          range={filters.range}
          onRangeChange={(range) => {
            onFiltersChange(prStatsFiltersForRange(filters, range));
          }}
        />
        {accountFilter}
        {account ? (
          <>
            <StatsScopeFilter
              filters={filters}
              teams={teams}
              onFiltersChange={onFiltersChange}
            />
            <StatsRepositoriesFilter
              repositories={repositories}
              selected={filters.repos}
              onSelectedChange={(repos) => {
                onFiltersChange({ ...filters, repos });
              }}
            />
          </>
        ) : null}
        {filters.scope === "me" ? null : (
          <View className="flex-row items-center gap-xs pl-xs">
            <Switch
              checked={filters.includeBots}
              aria-labelledby={includeBotsLabelId}
              onValueChange={(includeBots) => {
                onFiltersChange({ ...filters, includeBots });
              }}
            />
            <Text nativeID={includeBotsLabelId} className="text-sm">
              Include bots
            </Text>
          </View>
        )}
      </View>
      {display.view === "opened" ? (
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
