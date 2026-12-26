import type {
  PrReviewResultSeries,
  PrReviewResultSeriesPoint,
  PrStatsGranularity,
} from "@reviewflow/modules";
import {
  formatPrReviewResultLabel,
  formatPrShare,
  formatPrStatsPeriod,
  formatTimesSentBack,
} from "@reviewflow/modules";
import { Box, EmptyState, Text } from "alouette";
import { ChartBarRegularIcon } from "alouette-icons/phosphor-icons/ChartBar";
import type { ReactNode } from "react";
import { StatsCardSkeleton } from "./StatsCardSkeleton.tsx";
import { StatsChartFrame } from "./StatsChartFrame.tsx";
import { StatsHeadline } from "./StatsHeadline.tsx";
import type { StatsPlotBar } from "./StatsPlot.tsx";
import { StatsPlot } from "./StatsPlot.tsx";

/** always up to everything, so that a small share looks small */
const percentTicks = [0, 25, 50, 75, 100].map((percent) => ({
  value: percent,
  label: `${percent}%`,
}));

const toBar = ({ start, share }: PrReviewResultSeriesPoint): StatsPlotBar => {
  if (!share) {
    return { start, value: 0, segments: [], description: "nothing merged" };
  }
  return {
    start,
    value: (share.count / share.total) * 100,
    segments:
      share.count > 0
        ? [{ key: "share", fill: "bg-chart-merged", weight: 1 }]
        : [],
    description: `${formatPrShare(share)}, ${share.count} of ${share.total}`,
  };
};

interface PrReviewResultCardProps {
  series: PrReviewResultSeries;
  granularity: PrStatsGranularity;
}

function PrReviewResultCard({
  series: { result, overall, timesSentBack, points },
  granularity,
}: PrReviewResultCardProps): ReactNode {
  const firstPeriod = points[0]?.start;
  if (!overall || firstPeriod === undefined) return null;

  const share = formatPrShare(overall);
  const label = formatPrReviewResultLabel(result, overall);
  const times = timesSentBack ? formatTimesSentBack(timesSentBack) : "";

  return (
    <Box className="surface surface-sm gap-m md:surface-md">
      <Box className="gap-xxs">
        <StatsHeadline value={share} label={label} />
        {times ? <Text className="text-sm text-muted">{times}</Text> : null}
      </Box>
      {overall.count === 0 ? null : (
        <StatsPlot
          bars={points.map(toBar)}
          ticks={percentTicks}
          granularity={granularity}
          summary={`${share} ${label} over ${points.length} ${granularity}s, since ${formatPrStatsPeriod(firstPeriod, granularity)} (UTC)`}
          plotClassName="h-[120px]"
        />
      )}
    </Box>
  );
}

interface PrReviewResultsChartProps {
  /** one per result, as `toPrReviewResultsSeries` gives them; `undefined`: not read yet */
  series: readonly PrReviewResultSeries[] | undefined;
  granularity: PrStatsGranularity;
  /** a read failed: with a series, it is the last one read */
  errorMessage?: string;
  /** another read is on its way: the series is the one it replaces, kept in place */
  refreshing?: boolean;
}

/** What the reviews of the merged pull requests came to, a share of them each. */
export function PrReviewResultsChart({
  series,
  granularity,
  errorMessage,
  refreshing = false,
}: PrReviewResultsChartProps): ReactNode {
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
          title="No pull request merged"
        />
      ) : (
        series?.map((resultSeries) => (
          <PrReviewResultCard
            key={resultSeries.result}
            series={resultSeries}
            granularity={granularity}
          />
        ))
      )}
    </StatsChartFrame>
  );
}
