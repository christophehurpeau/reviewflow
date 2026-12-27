import type { PrOutcome, PrStatsPoint } from "./StatsService.ts";
import type { PrStatsPeriodsRange } from "./utcPeriods.ts";
import { listPrStatsPeriodStarts } from "./utcPeriods.ts";

export const prOutcomes: readonly PrOutcome[] = ["merged", "closed", "open"];

/** `merged`: by merge date. `opened`: by opening date, split by outcome. */
export type PrStatsCountView = "merged" | "opened";

export interface PrStatsSeriesPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  total: number;
  /** what `total` adds up; 0 for an outcome the view does not show */
  outcomes: Record<PrOutcome, number>;
  /** what `total` adds up in the `merged` view, by account id; empty in the `opened` one */
  accounts: Record<number, number>;
}

export interface ToPrStatsSeriesOptions extends PrStatsPeriodsRange {
  view: PrStatsCountView;
  /** shown in the `opened` view; the `merged` view only ever has `merged` */
  outcomes: readonly PrOutcome[];
}

const selectOutcomes = (
  point: PrStatsPoint | undefined,
  view: PrStatsCountView,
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
  { view, outcomes, ...range }: ToPrStatsSeriesOptions,
): PrStatsSeriesPoint[] => {
  const pointsByStart = new Map(points.map((point) => [point.start, point]));

  return listPrStatsPeriodStarts(range).map((start) => {
    const point = pointsByStart.get(start);
    const shown = selectOutcomes(point, view, outcomes);
    return {
      start,
      total: shown.merged + shown.closed + shown.open,
      outcomes: shown,
      accounts: view === "merged" ? (point?.mergedByAccount ?? {}) : {},
    };
  });
};
