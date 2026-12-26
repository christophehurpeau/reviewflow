import type {
  PrOutcome,
  PrStatsGranularity,
  PrStatsSeriesPoint,
} from "@reviewflow/modules";
import { formatPrStatsPeriod, getPrStatsAxisTicks } from "@reviewflow/modules";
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

const formatOutcomeCounts = (
  counts: Record<PrOutcome, number>,
  outcomes: readonly PrOutcome[],
): string =>
  outcomes
    .map((outcome) => `${formatCount(counts[outcome])} ${outcome}`)
    .join(", ");

const sumOutcomes = (
  series: readonly PrStatsSeriesPoint[],
): Record<PrOutcome, number> => ({
  merged: series.reduce((total, point) => total + point.outcomes.merged, 0),
  closed: series.reduce((total, point) => total + point.outcomes.closed, 0),
  open: series.reduce((total, point) => total + point.outcomes.open, 0),
});

const toBar = (
  { start, total, outcomes: counts }: PrStatsSeriesPoint,
  outcomes: readonly PrOutcome[],
): StatsPlotBar => ({
  start,
  value: total,
  segments: outcomes
    .filter((outcome) => counts[outcome] > 0)
    .map((outcome) => ({
      key: outcome,
      fill: outcomeFills[outcome],
      weight: counts[outcome],
    })),
  description: formatOutcomeCounts(counts, outcomes),
});

interface PrStatsLegendItemProps {
  outcome: PrOutcome;
  count: number;
}

function PrStatsLegendItem({
  outcome,
  count,
}: PrStatsLegendItemProps): ReactNode {
  return (
    <View className="flex-row items-center gap-xs">
      <View className={`size-[10px] rounded-[2px] ${outcomeFills[outcome]}`} />
      <Text className="text-sm text-muted">
        <Text className="font-body-bold text-sharp">{formatCount(count)}</Text>
        {` ${outcome}`}
      </Text>
    </View>
  );
}

interface PrStatsLegendProps {
  outcomes: readonly PrOutcome[];
  counts: Record<PrOutcome, number>;
}

/** A single series needs none: the total's label already names it. */
function PrStatsLegend({ outcomes, counts }: PrStatsLegendProps): ReactNode {
  if (outcomes.length < 2) return null;

  return (
    <View className="flex-row flex-wrap gap-x-m gap-y-xxs">
      {outcomes.map((outcome) => (
        <PrStatsLegendItem
          key={outcome}
          outcome={outcome}
          count={counts[outcome]}
        />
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
  granularity: PrStatsGranularity;
  totalLabel: string;
  emptyTitle: string;
}

function PrStatsCard({
  series,
  outcomes,
  granularity,
  totalLabel,
  emptyTitle,
}: PrStatsCardProps): ReactNode {
  const total = sumTotals(series);
  const firstPeriod = series[0]?.start;

  if (total === 0 || firstPeriod === undefined) {
    return <EmptyState icon={<ChartBarRegularIcon />} title={emptyTitle} />;
  }

  const counts = sumOutcomes(series);
  const breakdown =
    outcomes.length > 1 ? `: ${formatOutcomeCounts(counts, outcomes)}` : "";

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <View className="gap-xs">
        <View className="flex-row flex-wrap items-baseline gap-x-xs">
          <Text className="font-heading-extrabold text-4xl">
            {formatCount(total)}
          </Text>
          <Text className="text-muted">{totalLabel}</Text>
        </View>
        <PrStatsLegend outcomes={outcomes} counts={counts} />
      </View>
      <StatsPlot
        bars={series.map((point) => toBar(point, outcomes))}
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
