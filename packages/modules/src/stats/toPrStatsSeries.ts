import type {
  PrOutcome,
  PrStatsGranularity,
  PrStatsPoint,
} from "./StatsService.ts";
import {
  toNextPrStatsPeriodStart,
  toPrStatsPeriodStart,
  toUtcDayString,
} from "./utcPeriods.ts";

export const prOutcomes: readonly PrOutcome[] = ["merged", "closed", "open"];

/** `merged`: by merge date. `opened`: by opening date, split by outcome. */
export type PrStatsView = "merged" | "opened";

export interface PrStatsSeriesPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  total: number;
  /** what `total` adds up; 0 for an outcome the view does not show */
  outcomes: Record<PrOutcome, number>;
}

export interface ToPrStatsSeriesOptions {
  view: PrStatsView;
  /** shown in the `opened` view; the `merged` view only ever has `merged` */
  outcomes: readonly PrOutcome[];
  granularity: PrStatsGranularity;
  /** the period holding `from` is the first of the series */
  from: Date;
  /** the period holding `to` is the last */
  to: Date;
}

const selectOutcomes = (
  point: PrStatsPoint | undefined,
  view: PrStatsView,
  shownOutcomes: readonly PrOutcome[],
): Record<PrOutcome, number> => {
  if (view === "merged") {
    return { merged: point?.merged ?? 0, closed: 0, open: 0 };
  }

  const countOf = (outcome: PrOutcome): number =>
    shownOutcomes.includes(outcome) ? (point?.opened[outcome] ?? 0) : 0;
  return {
    merged: countOf("merged"),
    closed: countOf("closed"),
    open: countOf("open"),
  };
};

/**
 * The server only sends the periods something happened in: a chart needs every
 * period from `from` to `to`, the empty ones at zero.
 */
export const toPrStatsSeries = (
  points: readonly PrStatsPoint[],
  { view, outcomes, granularity, from, to }: ToPrStatsSeriesOptions,
): PrStatsSeriesPoint[] => {
  const pointsByStart = new Map(points.map((point) => [point.start, point]));
  const lastStart = toPrStatsPeriodStart(to, granularity);
  const series: PrStatsSeriesPoint[] = [];

  for (
    let periodStart = toPrStatsPeriodStart(from, granularity);
    periodStart <= lastStart;
    periodStart = toNextPrStatsPeriodStart(periodStart, granularity)
  ) {
    const start = toUtcDayString(periodStart);
    const shown = selectOutcomes(pointsByStart.get(start), view, outcomes);
    series.push({
      start,
      total: shown.merged + shown.closed + shown.open,
      outcomes: shown,
    });
  }

  return series;
};
