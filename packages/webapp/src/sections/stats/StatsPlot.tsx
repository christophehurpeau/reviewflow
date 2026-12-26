import type { PrStatsGranularity } from "@reviewflow/modules";
import {
  formatPrStatsDay,
  formatPrStatsPeriod,
  getPrStatsAxisLabels,
} from "@reviewflow/modules";
import { Text, Tooltip, View } from "alouette";
import type { ReactNode } from "react";

/** as many as stay readable side by side in the plot of a phone */
const maxAxisLabels = 5;

export interface StatsPlotTick {
  value: number;
  label: string;
}

export interface StatsPlotSegment {
  key: string;
  /** background class of the fill */
  fill: string;
  /** its share of the bar, against the other segments */
  weight: number;
}

export interface StatsPlotBar {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  value: number;
  /** from the bottom up; none draws no bar, which a value of 0 does */
  segments: readonly StatsPlotSegment[];
  /** what its tooltip says of it, before its period */
  description: string;
}

interface StatsPlotColumnProps {
  bar: StatsPlotBar;
  granularity: PrStatsGranularity;
  /** the value the top of the plot stands for */
  axisTop: number;
}

function StatsPlotColumn({
  bar,
  granularity,
  axisTop,
}: StatsPlotColumnProps): ReactNode {
  return (
    <Tooltip
      // the plot is one image, named with its totals: a bar has no name to describe
      describes={false}
      content={`${bar.description}, ${formatPrStatsPeriod(bar.start, granularity)}`}
      render={({ onPointerEnter, onPointerLeave }) => (
        <View
          testID="pr-stats-bar"
          className="group h-full min-w-0 flex-1 items-center justify-end"
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
        >
          {bar.segments.length > 0 ? (
            <View
              className="min-h-[2px] w-[70%] max-w-[24px] min-w-[2px] flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px] transition-opacity duration-fast group-hover:opacity-70"
              style={{ height: `${(bar.value / axisTop) * 100}%` }}
            >
              {bar.segments.map(({ key, fill, weight }) => (
                <View
                  key={key}
                  className={`basis-0 ${fill}`}
                  style={{ flexGrow: weight }}
                />
              ))}
            </View>
          ) : null}
        </View>
      )}
    />
  );
}

interface StatsPlotProps {
  bars: readonly StatsPlotBar[];
  /** from 0 to the top of the plot */
  ticks: readonly StatsPlotTick[];
  granularity: PrStatsGranularity;
  /** the plot as text */
  summary: string;
  /** the height of the bars' area */
  plotClassName: string;
}

/** One bar per period over a value axis, as plain views. */
export function StatsPlot({
  bars,
  ticks,
  granularity,
  summary,
  plotClassName,
}: StatsPlotProps): ReactNode {
  const axisTop = Math.max(...ticks.map(({ value }) => value));
  const labels = getPrStatsAxisLabels(
    bars.map(({ start }) => start),
    maxAxisLabels,
  );

  return (
    <View role="img" aria-label={summary} className="gap-xs pt-xs">
      <View className={plotClassName}>
        {ticks.map(({ value, label }) => (
          <View
            key={value}
            className="absolute inset-x-0 h-0 flex-row items-center gap-xs"
            style={{ bottom: `${(value / axisTop) * 100}%` }}
          >
            <Text
              numberOfLines={1}
              className="w-[40px] text-right text-xs text-muted"
            >
              {label}
            </Text>
            <View className="h-px flex-1 bg-border-muted" />
          </View>
        ))}
        <View className="absolute inset-y-0 right-0 left-[48px] flex-row items-end">
          {bars.map((bar) => (
            <StatsPlotColumn
              key={bar.start}
              bar={bar}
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
