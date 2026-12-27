import type {
  PrOutcome,
  PrStatsAccount,
  PrStatsAccountStack,
  PrStatsGranularity,
  PrStatsSeriesPoint,
} from "@reviewflow/modules";
import {
  countPrStatsAccountStack,
  formatPrStatsPeriod,
  getPrStatsAxisTicks,
  toPrStatsAccountStacks,
} from "@reviewflow/modules";
import { Box, EmptyState, Text, View } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import type { StatsPlotBar, StatsPlotTick } from "./StatsPlot.tsx";
import { StatsPlot } from "./StatsPlot.tsx";

const formatCount = (count: number): string => count.toLocaleString("en-US");

/** in full, or compact on an axis reaching 10,000: one style per axis */
const toCountTicks = (max: number): StatsPlotTick[] => {
  const values = getPrStatsAxisTicks(max);
  const isCompact = Math.max(...values) >= 10_000;
  return values.map((value) => ({
    value,
    label: isCompact
      ? value.toLocaleString("en-US", { notation: "compact" })
      : formatCount(value),
  }));
};

const sumTotals = (series: readonly PrStatsSeriesPoint[]): number =>
  series.reduce((total, point) => total + point.total, 0);

/**
 * Told apart by more than their hue: a bar always stacks them in the order of
 * `prOutcomes`, the legend lists them in it, and a bar's tooltip names each
 * count. The fills are declared in `build-theme.ts`.
 */
const outcomeFills: Record<PrOutcome, string> = {
  merged: "bg-chart-merged",
  closed: "bg-chart-closed",
  open: "bg-chart-open",
};

/** by slot, in the order `build-theme.ts` declares them */
const accountFills = [
  "bg-chart-account-1",
  "bg-chart-account-2",
  "bg-chart-account-3",
  "bg-chart-account-4",
];
const otherAccountsFill = "bg-chart-other";

/** what each bar has a segment of */
interface PrStatsStack {
  key: string;
  /** what a count is of, after it: "merged", "in reviewflow" */
  label: string;
  fill: string;
  countOf: (point: PrStatsSeriesPoint) => number;
}

const toOutcomeStack = (outcome: PrOutcome): PrStatsStack => ({
  key: outcome,
  label: outcome,
  fill: outcomeFills[outcome],
  countOf: (point) => point.outcomes[outcome],
});

const toAccountStack = (stack: PrStatsAccountStack): PrStatsStack => ({
  key: stack.login ?? "",
  label: `in ${stack.login ?? "other accounts"}`,
  fill:
    (stack.slot === undefined ? undefined : accountFills[stack.slot]) ??
    otherAccountsFill,
  countOf: (point) => countPrStatsAccountStack(point, stack),
});

interface PrStatsStackCount {
  stack: PrStatsStack;
  count: number;
}

const formatStackCounts = (counts: readonly PrStatsStackCount[]): string =>
  counts
    .map(({ stack, count }) => `${formatCount(count)} ${stack.label}`)
    .join(", ");

interface ToBarOptions {
  stacks: readonly PrStatsStack[];
  /** the stacks split what was merged, which the bar then names first */
  byAccount: boolean;
}

const toBar = (
  point: PrStatsSeriesPoint,
  { stacks, byAccount }: ToBarOptions,
): StatsPlotBar => {
  const counts = stacks.map((stack) => ({
    stack,
    count: stack.countOf(point),
  }));
  const counted = counts.filter(({ count }) => count > 0);
  const merged = `${formatCount(point.total)} merged`;
  const mergedByAccount =
    counted.length > 0 ? `${merged}: ${formatStackCounts(counted)}` : merged;

  return {
    start: point.start,
    value: point.total,
    segments: counted.map(({ stack: { key, fill }, count }) => ({
      key,
      fill,
      weight: count,
    })),
    description: byAccount ? mergedByAccount : formatStackCounts(counts),
  };
};

function PrStatsLegendItem({
  stack: { label, fill },
  count,
}: PrStatsStackCount): ReactNode {
  return (
    <View className="flex-row items-center gap-xs">
      <View className={`size-[10px] rounded-[2px] ${fill}`} />
      <Text className="text-sm text-muted">
        <Text className="font-body-bold text-sharp">{formatCount(count)}</Text>
        {` ${label}`}
      </Text>
    </View>
  );
}

interface PrStatsLegendProps {
  counts: readonly PrStatsStackCount[];
}

function PrStatsLegend({ counts }: PrStatsLegendProps): ReactNode {
  return (
    <View className="flex-row flex-wrap gap-x-m gap-y-xxs">
      {counts.map(({ stack, count }) => (
        <PrStatsLegendItem key={stack.key} stack={stack} count={count} />
      ))}
    </View>
  );
}

function PrStatsChartSkeleton(): ReactNode {
  return (
    <Box className="surface surface-sm gap-l md:surface-md">
      <View className="skeleton h-[48px] w-[220px]" />
      <View className="skeleton h-[208px]" />
    </Box>
  );
}

interface PrStatsCardProps {
  series: readonly PrStatsSeriesPoint[];
  outcomes: readonly PrOutcome[];
  accounts?: readonly PrStatsAccount[];
  granularity: PrStatsGranularity;
  totalLabel: string;
  emptyTitle: string;
}

function PrStatsCard({
  series,
  outcomes,
  accounts = [],
  granularity,
  totalLabel,
  emptyTitle,
}: PrStatsCardProps): ReactNode {
  const total = sumTotals(series);
  const firstPeriod = series[0]?.start;

  if (total === 0 || firstPeriod === undefined) {
    return <EmptyState icon={<ChartBarRegularIcon />} title={emptyTitle} />;
  }

  const accountStacks = toPrStatsAccountStacks(accounts, series);
  const byAccount = accountStacks.length > 0;
  const stacks = byAccount
    ? accountStacks.map(toAccountStack)
    : outcomes.map(toOutcomeStack);
  const counts = stacks.map((stack) => ({
    stack,
    count: series.reduce((sum, point) => sum + stack.countOf(point), 0),
  }));
  // a single outcome is what the total's label names, a single account is not
  const hasBreakdown = byAccount || stacks.length > 1;
  const breakdown = hasBreakdown ? `: ${formatStackCounts(counts)}` : "";

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <View className="gap-xs">
        <View className="flex-row flex-wrap items-baseline gap-x-xs">
          <Text className="font-heading-extrabold text-4xl">
            {formatCount(total)}
          </Text>
          <Text className="text-muted">{totalLabel}</Text>
        </View>
        {hasBreakdown ? <PrStatsLegend counts={counts} /> : null}
      </View>
      <StatsPlot
        bars={series.map((point) => toBar(point, { stacks, byAccount }))}
        ticks={toCountTicks(Math.max(...series.map((point) => point.total)))}
        granularity={granularity}
        summary={`${formatCount(total)} ${totalLabel} over ${series.length} ${granularity}s, since ${formatPrStatsPeriod(firstPeriod, granularity)} (UTC)${breakdown}`}
        plotClassName="h-[180px]"
      />
    </Box>
  );
}

interface PrStatsChartProps {
  /** `undefined`: not read yet */
  series: readonly PrStatsSeriesPoint[] | undefined;
  /**
   * What the series counts, in the order of `prOutcomes`: the outcomes
   * `toPrStatsSeries` was given, or `merged` alone in its `merged` view.
   */
  outcomes: readonly PrOutcome[];
  /**
   * The accounts a series of merged pull requests spans, in the order they are
   * stacked in place of the outcomes. Fewer than two: nothing to split by.
   */
  accounts?: readonly PrStatsAccount[];
  granularity: PrStatsGranularity;
  /** what the total counts, after it: "pull requests merged" */
  totalLabel: string;
  emptyTitle: string;
  /** a read failed: with a series, it is the last one read */
  errorMessage?: string;
  /** another read is on its way: the series is the one it replaces, kept in place */
  refreshing?: boolean;
}

export function PrStatsChart({
  series,
  errorMessage,
  refreshing = false,
  ...cardProps
}: PrStatsChartProps): ReactNode {
  return (
    <StatsChartFrame
      skeleton={<PrStatsChartSkeleton />}
      errorMessage={errorMessage}
      refreshing={refreshing}
    >
      {series ? <PrStatsCard series={series} {...cardProps} /> : undefined}
    </StatsChartFrame>
  );
}
