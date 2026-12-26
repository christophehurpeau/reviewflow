import type { DaysOffInterval } from "./publicHolidays.ts";
import { listPublicHolidays, readCalendarPlace } from "./publicHolidays.ts";
import { toZonedDayStart } from "./zonedDay.ts";

const dayMs = 24 * 60 * 60 * 1000;

const addDays = (day: Date, count: number): Date =>
  new Date(day.getTime() + count * dayMs);

const isoWeekday = (day: Date): number => day.getUTCDay() || 7;

const listWeekendDays = (
  publicHolidays: string | undefined,
  year: number,
): DaysOffInterval[] => {
  const { timeZone, weekend } = readCalendarPlace(publicHolidays);
  const intervals: DaysOffInterval[] = [];
  for (
    let day = new Date(Date.UTC(year, 0, 1));
    day.getUTCFullYear() === year;
    day = addDays(day, 1)
  ) {
    if (weekend.includes(isoWeekday(day))) {
      intervals.push({
        start: toZonedDayStart(day, timeZone).getTime(),
        end: toZonedDayStart(addDays(day, 1), timeZone).getTime(),
      });
    }
  }
  return intervals;
};

const daysOffByCalendarYear = new Map<string, DaysOffInterval[]>();

const listDaysOffOfYear = (
  publicHolidays: string | undefined,
  year: number,
): DaysOffInterval[] => {
  const key = `${publicHolidays ?? ""}/${year}`;
  const known = daysOffByCalendarYear.get(key);
  if (known) return known;
  const daysOff = [
    ...listWeekendDays(publicHolidays, year),
    ...(publicHolidays ? listPublicHolidays(publicHolidays, year) : []),
  ];
  daysOffByCalendarYear.set(key, daysOff);
  return daysOff;
};

/** a holiday on a weekend is off once */
const mergeIntervals = (
  intervals: readonly DaysOffInterval[],
): DaysOffInterval[] => {
  const merged: DaysOffInterval[] = [];
  for (const { start, end } of intervals.toSorted(
    (a, b) => a.start - b.start,
  )) {
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
};

interface CountedInterval extends DaysOffInterval {
  /** the time off before it */
  before: number;
}

const countBefore = (
  intervals: readonly DaysOffInterval[],
): CountedInterval[] => {
  let before = 0;
  return intervals.map(({ start, end }) => {
    const counted = { start, end, before };
    before += end - start;
    return counted;
  });
};

/** the time off from the first interval to `instant` */
const getTimeOffUntil = (
  intervals: readonly CountedInterval[],
  instant: number,
): number => {
  let low = 0;
  let high = intervals.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (intervals[middle]!.start < instant) low = middle + 1;
    else high = middle;
  }
  const last = intervals[low - 1];
  return last ? last.before + Math.min(instant, last.end) - last.start : 0;
};

export type MeasureDelay = (start: Date, end: Date) => number;

export interface WorkingTimeOptions {
  /** the account's option; absent: the days off are Saturday and Sunday, in UTC */
  publicHolidays: string | undefined;
  /** nothing is measured before */
  from: Date;
  /** nor after */
  to: Date;
}

/**
 * Measures the time between two dates less the days off in it. Whole days are
 * left out, the nights of the others are not: from Friday 17:00 to Monday 10:00
 * is 17 hours.
 */
export const createWorkingTimeMeasure = ({
  publicHolidays,
  from,
  to,
}: WorkingTimeOptions): MeasureDelay => {
  // a zone ahead of or behind UTC starts its year on another UTC day
  const firstYear = addDays(from, -1).getUTCFullYear();
  const lastYear = addDays(to, 1).getUTCFullYear();
  const years = Array.from(
    { length: lastYear - firstYear + 1 },
    (_, index) => firstYear + index,
  );
  const intervals = countBefore(
    mergeIntervals(
      years.flatMap((year) => listDaysOffOfYear(publicHolidays, year)),
    ),
  );

  return (start, end) =>
    end.getTime() -
    start.getTime() -
    (getTimeOffUntil(intervals, end.getTime()) -
      getTimeOffUntil(intervals, start.getTime()));
};

export const measureElapsedTime: MeasureDelay = (start, end) =>
  end.getTime() - start.getTime();
