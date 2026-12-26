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
import { Box, EmptyState, Text } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";
import { PrCycleTimesBySize } from "./PrCycleTimesBySize.tsx";
import { StatsCardSkeleton } from "./StatsCardSkeleton.tsx";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import { StatsHeadline } from "./StatsHeadline.tsx";
import type { StatsPlotBar } from "./StatsPlot.tsx";
import { StatsPlot } from "./StatsPlot.tsx";

const neverReachedTexts: Record<PrCycleStep, string> = {
  firstReview: "No merged pull request was reviewed",
  approval: "No merged pull request was approved",
  merge: "No pull request merged",
  mergeAfterApproval: "No pull request was merged after its approval",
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
      <StatsHeadline value={median} label={label} />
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
 * each on its own axis, a review being hours where a merge can be days. Then
 * the same medians per size.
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
          <StatsCardSkeleton />
          <StatsCardSkeleton />
          <StatsCardSkeleton />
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
        series && (
          <>
            {series.map((stepSeries) => (
              <PrCycleStepCard
                key={stepSeries.step}
                series={stepSeries}
                granularity={granularity}
              />
            ))}
            <PrCycleTimesBySize series={series} />
          </>
        )
      )}
    </StatsChartFrame>
  );
}
