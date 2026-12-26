import type { PrStatsGranularity } from "./StatsService.ts";

const dayMs = 24 * 60 * 60 * 1000;
const utcDayPattern = /^\d{4}-\d{2}-\d{2}$/;

const daysSinceMonday = (date: Date): number => (date.getUTCDay() + 6) % 7;

export const toUtcDayStart = (date: Date): Date =>
  new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );

/** Monday 00:00 UTC of the ISO week `date` falls in */
export const toUtcWeekStart = (date: Date): Date =>
  new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate() - daysSinceMonday(date),
    ),
  );

/** `YYYY-MM-DD` */
export const toUtcDayString = (date: Date): string =>
  date.toISOString().slice(0, 10);

/** `undefined` unless `day` is a real `YYYY-MM-DD` date */
export const parseUtcDay = (day: string): Date | undefined => {
  if (!utcDayPattern.test(day)) return undefined;
  const date = new Date(`${day}T00:00:00.000Z`);
  // `2026-02-30` parses as March 2nd on some engines, as invalid on others
  if (Number.isNaN(date.getTime()) || toUtcDayString(date) !== day) {
    return undefined;
  }
  return date;
};

export const toPrStatsPeriodStart = (
  date: Date,
  granularity: PrStatsGranularity,
): Date =>
  granularity === "week" ? toUtcWeekStart(date) : toUtcDayStart(date);

/** `periodStart` is a UTC midnight, so adding whole days never crosses a clock change */
export const toNextPrStatsPeriodStart = (
  periodStart: Date,
  granularity: PrStatsGranularity,
): Date =>
  new Date(periodStart.getTime() + (granularity === "week" ? 7 : 1) * dayMs);

export interface PrStatsPeriodsRange {
  granularity: PrStatsGranularity;
  /** the period holding `from` is the first */
  from: Date;
  /** the period holding `to` is the last */
  to: Date;
}

/** every period of the range, as `YYYY-MM-DD`, oldest first */
export const listPrStatsPeriodStarts = ({
  granularity,
  from,
  to,
}: PrStatsPeriodsRange): string[] => {
  const lastStart = toPrStatsPeriodStart(to, granularity);
  const starts: string[] = [];
  for (
    let periodStart = toPrStatsPeriodStart(from, granularity);
    periodStart <= lastStart;
    periodStart = toNextPrStatsPeriodStart(periodStart, granularity)
  ) {
    starts.push(toUtcDayString(periodStart));
  }
  return starts;
};
