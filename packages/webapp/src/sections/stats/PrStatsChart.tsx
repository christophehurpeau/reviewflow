import type {
  PrOutcome,
  PrStatsGranularity,
  PrStatsSeriesPoint,
} from "@reviewflow/modules";
import {
  formatPrStatsDay,
  formatPrStatsPeriod,
  getPrStatsAxisLabels,
  getPrStatsAxisTicks,
} from "@reviewflow/modules";
import { Box, EmptyState, ErrorMessage, Text, Tooltip, View } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";

/** as many as stay readable side by side in the plot of a phone */
const maxAxisLabels = 5;

const formatCount = (count: number): string => count.toLocaleString("en-US");

/** in full, or compact on an axis reaching 10,000: one style per axis */
const formatTick = (tick: number, axisTop: number): string =>
  axisTop >= 10_000
    ? tick.toLocaleString("en-US", { notation: "compact" })
    : formatCount(tick);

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

interface PrStatsBarSegmentProps {
  outcome: PrOutcome;
  count: number;
}

function PrStatsBarSegment({
  outcome,
  count,
}: PrStatsBarSegmentProps): ReactNode {
  if (count === 0) return null;

  return (
    <View
      className={`basis-0 ${outcomeFills[outcome]}`}
      style={{ flexGrow: count }}
    />
  );
}

interface PrStatsBarProps {
  point: PrStatsSeriesPoint;
  outcomes: readonly PrOutcome[];
  granularity: PrStatsGranularity;
  /** the count the top of the plot stands for */
  axisTop: number;
}

function PrStatsBar({
  point,
  outcomes,
  granularity,
  axisTop,
}: PrStatsBarProps): ReactNode {
  return (
    <Tooltip
      // the plot is one image, named with its totals: a bar has no name to describe
      describes={false}
      content={`${formatOutcomeCounts(point.outcomes, outcomes)}, ${formatPrStatsPeriod(point.start, granularity)}`}
      render={({ onPointerEnter, onPointerLeave }) => (
        <View
          testID="pr-stats-bar"
          className="group h-full min-w-0 flex-1 items-center justify-end"
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
        >
          {point.total > 0 ? (
            <View
              className="min-h-[2px] w-[70%] max-w-[24px] min-w-[2px] flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px] transition-opacity duration-fast group-hover:opacity-70"
              style={{ height: `${(point.total / axisTop) * 100}%` }}
            >
              <PrStatsBarSegment
                outcome="merged"
                count={point.outcomes.merged}
              />
              <PrStatsBarSegment
                outcome="closed"
                count={point.outcomes.closed}
              />
              <PrStatsBarSegment outcome="open" count={point.outcomes.open} />
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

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

interface PrStatsPlotProps {
  series: readonly PrStatsSeriesPoint[];
  outcomes: readonly PrOutcome[];
  granularity: PrStatsGranularity;
  summary: string;
}

function PrStatsPlot({
  series,
  outcomes,
  granularity,
  summary,
}: PrStatsPlotProps): ReactNode {
  const ticks = getPrStatsAxisTicks(
    Math.max(...series.map(({ total }) => total)),
  );
  const axisTop = Math.max(...ticks);
  const labels = getPrStatsAxisLabels(
    series.map(({ start }) => start),
    maxAxisLabels,
  );

  return (
    <View role="img" aria-label={summary} className="gap-xs pt-xs">
      <View className="h-[180px]">
        {ticks.map((tick) => (
          <View
            key={tick}
            className="absolute inset-x-0 h-0 flex-row items-center gap-xs"
            style={{ bottom: `${(tick / axisTop) * 100}%` }}
          >
            <Text
              numberOfLines={1}
              className="w-[40px] text-right text-xs text-muted"
            >
              {formatTick(tick, axisTop)}
            </Text>
            <View className="h-px flex-1 bg-border-muted" />
          </View>
        ))}
        <View className="absolute inset-y-0 right-0 left-[48px] flex-row items-end">
          {series.map((point) => (
            <PrStatsBar
              key={point.start}
              point={point}
              outcomes={outcomes}
              granularity={granularity}
              axisTop={axisTop}
            />
          ))}
        </View>
      </View>
      <View className="ml-[48px] flex-row">
        {labels.map(({ start, span }) => (
          <Text
            key={start}
            numberOfLines={1}
            className="basis-0 text-xs text-muted"
            style={{ flexGrow: span }}
          >
            {formatPrStatsDay(start)}
          </Text>
        ))}
      </View>
    </View>
  );
}

function PrStatsChartSkeleton(): ReactNode {
  return (
    <Box
      role="status"
      aria-label="Loading stats"
      className="surface surface-sm gap-l md:surface-md"
    >
      <View className="skeleton h-[48px] w-[220px]" />
      <View className="skeleton h-[208px]" />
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
  outcomes,
  granularity,
  totalLabel,
  emptyTitle,
  errorMessage,
  refreshing = false,
}: PrStatsChartProps): ReactNode {
  if (!series) {
    return errorMessage ? (
      <ErrorMessage>{errorMessage}</ErrorMessage>
    ) : (
      <PrStatsChartSkeleton />
    );
  }

  const total = sumTotals(series);
  const firstPeriod = series[0]?.start;
  const counts = sumOutcomes(series);
  const breakdown =
    outcomes.length > 1 ? `: ${formatOutcomeCounts(counts, outcomes)}` : "";

  return (
    <View className="gap-m">
      {errorMessage ? <ErrorMessage>{errorMessage}</ErrorMessage> : null}
      <View
        aria-busy={refreshing}
        className={
          refreshing
            ? "opacity-60 transition-opacity duration-fast"
            : "transition-opacity duration-fast"
        }
      >
        {total === 0 || firstPeriod === undefined ? (
          <EmptyState icon={<ChartBarRegularIcon />} title={emptyTitle} />
        ) : (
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
            <PrStatsPlot
              series={series}
              outcomes={outcomes}
              granularity={granularity}
              summary={`${formatCount(total)} ${totalLabel} over ${series.length} ${granularity}s, since ${formatPrStatsPeriod(firstPeriod, granularity)} (UTC)${breakdown}`}
            />
          </Box>
        )}
      </View>
    </View>
  );
}
