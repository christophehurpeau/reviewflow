import type {
  PrCycleStep,
  PrCycleTimesSeries,
  PrCycleTimesSeriesPoint,
  PrStatsGranularity,
} from "@reviewflow/modules";
import {
  formatPrCycleStepLabel,
  formatPrDelay,
  formatPrStatsPeriod,
  getPrDelayAxisTicks,
} from "@reviewflow/modules";
import { Box, EmptyState, Text, View } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import type { StatsPlotBar } from "./StatsPlot.tsx";
import { StatsPlot } from "./StatsPlot.tsx";

const neverReachedTexts: Record<PrCycleStep, string> = {
  firstReview: "No merged pull request was reviewed",
  approval: "No merged pull request was approved",
  merge: "No pull request merged",
};

/** the fill of merged pull requests in the other views: they are what is timed */
const barFill = "bg-chart-merged";

const toBar = ({ start, delay }: PrCycleTimesSeriesPoint): StatsPlotBar => {
  if (!delay) {
    return { start, value: 0, segments: [], description: "no pull request" };
  }
  const { medianMs, count } = delay;
  return {
    start,
    value: medianMs,
    segments: [{ key: "median", fill: barFill, weight: 1 }],
    description:
      count === 1
        ? `${formatPrDelay(medianMs)}, 1 pull request`
        : `${formatPrDelay(medianMs)}, median of ${count.toLocaleString("en-US")} pull requests`,
  };
};

interface PrCycleStepCardProps {
  series: PrCycleTimesSeries;
  granularity: PrStatsGranularity;
}

function PrCycleStepCard({
  series: { step, overall, points },
  granularity,
}: PrCycleStepCardProps): ReactNode {
  const firstPeriod = points[0]?.start;

  if (!overall || firstPeriod === undefined) {
    return (
      <Box className="surface surface-sm md:surface-md">
        <Text className="text-muted">{neverReachedTexts[step]}</Text>
      </Box>
    );
  }

  const median = formatPrDelay(overall.medianMs);
  const label = formatPrCycleStepLabel(step, overall.count);
  const longest = Math.max(...points.map(({ delay }) => delay?.medianMs ?? 0));

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <View className="flex-row flex-wrap items-baseline gap-x-xs">
        <Text className="font-heading-extrabold text-2xl">{median}</Text>
        <Text className="text-muted">{label}</Text>
      </View>
      <StatsPlot
        bars={points.map(toBar)}
        ticks={getPrDelayAxisTicks(longest).map((tick) => ({
          value: tick.valueMs,
          label: tick.label,
        }))}
        granularity={granularity}
        summary={`${median} ${label} over ${points.length} ${granularity}s, since ${formatPrStatsPeriod(firstPeriod, granularity)} (UTC)`}
        plotClassName="h-[120px]"
      />
    </Box>
  );
}

function PrCycleStepSkeleton(): ReactNode {
  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <View className="skeleton h-[32px] w-[220px]" />
      <View className="skeleton h-[148px]" />
    </Box>
  );
}

interface PrCycleTimesChartProps {
  /** one per step, as `toPrCycleTimesSeries` gives them; `undefined`: not read yet */
  series: readonly PrCycleTimesSeries[] | undefined;
  granularity: PrStatsGranularity;
  /** a read failed: with a series, it is the last one read */
  errorMessage?: string;
  /** another read is on its way: the series is the one it replaces, kept in place */
  refreshing?: boolean;
}

/**
 * How long merged pull requests took to reach each step: one chart per step,
 * each on its own axis, a review being hours where a merge can be days.
 */
export function PrCycleTimesChart({
  series,
  granularity,
  errorMessage,
  refreshing = false,
}: PrCycleTimesChartProps): ReactNode {
  const isEmpty = series?.every(({ overall }) => !overall);

  return (
    <StatsChartFrame
      skeleton={
        <>
          <PrCycleStepSkeleton />
          <PrCycleStepSkeleton />
          <PrCycleStepSkeleton />
        </>
      }
      errorMessage={errorMessage}
      refreshing={refreshing}
    >
      {isEmpty ? (
        <EmptyState
          icon={<ChartBarRegularIcon />}
          title={neverReachedTexts.merge}
        />
      ) : (
        series?.map((stepSeries) => (
          <PrCycleStepCard
            key={stepSeries.step}
            series={stepSeries}
            granularity={granularity}
          />
        ))
      )}
    </StatsChartFrame>
  );
}
