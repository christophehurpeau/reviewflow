import type {
  PrStatsPeriodsRange,
  ReviewLoad,
  ReviewLoadPoint,
} from "@reviewflow/modules";
import {
  formatPrStatsPeriod,
  formatReviewLoadLabel,
  formatReviews,
  getPrStatsAxisTicks,
  toReviewLoadSeries,
} from "@reviewflow/modules";
import { Box, EmptyState, Text } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";
import { ReviewSpreadCard } from "./ReviewSpreadCard.tsx";
import { StatsCardSkeleton } from "./StatsCardSkeleton.tsx";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import { StatsHeadline } from "./StatsHeadline.tsx";
import type { StatsPlotBar } from "./StatsPlot.tsx";
import { StatsPlot } from "./StatsPlot.tsx";

const toBar = (
  { start, reviews, reviewers }: ReviewLoadPoint,
  scope: ReviewLoad["scope"],
): StatsPlotBar => ({
  start,
  value: reviews,
  segments:
    reviews > 0 ? [{ key: "reviews", fill: "bg-chart-review", weight: 1 }] : [],
  description:
    scope === "me" || reviews === 0
      ? formatReviews(reviews)
      : `${formatReviews(reviews)} by ${reviewers} ${reviewers === 1 ? "person" : "people"}`,
});

interface ReviewsMadeCardProps {
  load: ReviewLoad;
  periods: PrStatsPeriodsRange;
}

function ReviewsMadeCard({ load, periods }: ReviewsMadeCardProps): ReactNode {
  const { granularity } = periods;
  const points = toReviewLoadSeries(load.points, periods);
  const firstPeriod = points[0]?.start;
  if (firstPeriod === undefined) return null;

  const value = load.reviews.toLocaleString("en-US");
  const label = formatReviewLoadLabel(load);

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <StatsHeadline value={value} label={label} />
      <StatsPlot
        bars={points.map((point) => toBar(point, load.scope))}
        ticks={getPrStatsAxisTicks(
          Math.max(...points.map(({ reviews }) => reviews)),
        ).map((tick) => ({
          value: tick,
          label: tick.toLocaleString("en-US"),
        }))}
        granularity={granularity}
        summary={`${value} ${label}, over ${points.length} ${granularity}s since ${formatPrStatsPeriod(firstPeriod, granularity)} (UTC)`}
        plotClassName="h-[180px]"
      />
    </Box>
  );
}

interface ReviewLoadChartProps {
  /** `undefined`: not read yet, or nothing in scope */
  load: ReviewLoad | undefined;
  /** what `load` was read for; `undefined`: not read yet */
  periods: PrStatsPeriodsRange | undefined;
  /** a read failed: with a load, it is the last one read */
  errorMessage?: string;
  /** another read is on its way: the load is the one it replaces, kept in place */
  refreshing?: boolean;
}

/**
 * How much is reviewed, and how evenly. Nobody is named nor ranked, and
 * nothing is good or bad in it: it is there to be talked about.
 */
export function ReviewLoadChart({
  load,
  periods,
  errorMessage,
  refreshing = false,
}: ReviewLoadChartProps): ReactNode {
  return (
    <StatsChartFrame
      skeleton={
        <>
          <StatsCardSkeleton />
          <StatsCardSkeleton />
        </>
      }
      errorMessage={errorMessage}
      refreshing={refreshing}
    >
      {((): ReactNode | undefined => {
        if (!periods) return undefined;
        if (!load || (load.reviews === 0 && !load.received)) {
          return (
            <EmptyState
              icon={<ChartBarRegularIcon />}
              title="No pull request reviewed"
            />
          );
        }
        return (
          <>
            <ReviewsMadeCard load={load} periods={periods} />
            <ReviewSpreadCard load={load} />
            <Text className="text-sm text-muted">
              This describes how reviews are shared. It is not a target for
              anyone.
            </Text>
          </>
        );
      })()}
    </StatsChartFrame>
  );
}
