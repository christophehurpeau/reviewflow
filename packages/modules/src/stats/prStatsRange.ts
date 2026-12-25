import type { PrStatsGranularity } from "./StatsService.ts";
import { toUtcDayStart } from "./utcPeriods.ts";

export const prStatsMaxMonthsPerWeek = 12;
export const prStatsMaxDaysPerDay = 90;

/** the earliest day a series of this granularity may start on, as of `now` */
export const getEarliestPrStatsFrom = (
  granularity: PrStatsGranularity,
  now: Date,
): Date => {
  const monthsBack = granularity === "week" ? prStatsMaxMonthsPerWeek : 0;
  const daysBack = granularity === "day" ? prStatsMaxDaysPerDay : 0;
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - monthsBack,
      now.getUTCDate() - daysBack,
    ),
  );
};

export interface ClampPrStatsFromOptions {
  from: Date;
  granularity: PrStatsGranularity;
  now: Date;
}

/**
 * The day the server reads from, whatever was asked: 12 months back per week,
 * 90 days back per day. The screen builds its series from the same day, so
 * both agree on where it starts.
 */
export const clampPrStatsFrom = ({
  from,
  granularity,
  now,
}: ClampPrStatsFromOptions): Date => {
  const earliest = getEarliestPrStatsFrom(granularity, now);
  return from < earliest ? earliest : toUtcDayStart(from);
};
