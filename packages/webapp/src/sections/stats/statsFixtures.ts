import type { PrStatsPoint, PrStatsSeriesPoint } from "@reviewflow/modules";
import {
  toNextPrStatsPeriodStart,
  toPrStatsPeriodStart,
  toPrStatsSeries,
  toUtcDayString,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-client";
import type { QueryParams } from "liwi-resources-client";
import type { ResourceResult } from "react-liwi";
import type { PrStatsPeriods } from "./StatsScreen.tsx";

const today = new Date("2026-12-10T15:42:00.000Z");
const ninetyDaysAgo = new Date("2026-09-11T00:00:00.000Z");
const twelveMonthsAgo = new Date("2025-12-10T00:00:00.000Z");

export const weeksOver90Days: PrStatsPeriods = {
  granularity: "week",
  from: ninetyDaysAgo,
  to: today,
};
export const daysOver90Days: PrStatsPeriods = {
  granularity: "day",
  from: ninetyDaysAgo,
  to: today,
};
export const weeksOver12Months: PrStatsPeriods = {
  granularity: "week",
  from: twelveMonthsAgo,
  to: today,
};

const isWeekend = (day: Date): boolean =>
  day.getUTCDay() === 0 || day.getUTCDay() === 6;

/** as many points as periods, the counts following a fixed wave: nobody merges on a weekend */
export const buildPoints = (
  { granularity, from, to }: PrStatsPeriods,
  scale = 1,
): PrStatsPoint[] => {
  const points: PrStatsPoint[] = [];
  const last = toPrStatsPeriodStart(to, granularity);

  for (
    let start = toPrStatsPeriodStart(from, granularity), index = 0;
    start <= last;
    start = toNextPrStatsPeriodStart(start, granularity), index++
  ) {
    const wave = ((index * 7) % 11) + 2;
    const merged =
      granularity === "day" && isWeekend(start) ? 0 : Math.round(wave * scale);
    if (merged > 0) {
      points.push({
        start: toUtcDayString(start),
        merged,
        closed: index % 3,
        opened: { merged, closed: index % 3, open: index % 4 },
      });
    }
  }

  return points;
};

export const buildMergedSeries = (
  periods: PrStatsPeriods,
  scale = 1,
): PrStatsSeriesPoint[] =>
  toPrStatsSeries(buildPoints(periods, scale), {
    view: "merged",
    outcomes: ["merged"],
    ...periods,
  });

type WithoutQuery<Resource> = Resource extends unknown
  ? Omit<Resource, "query" | "queryInfo">
  : never;

/** the resource a route hands down, less the two fields only a websocket builds */
const fakeResource = <Data, Params extends QueryParams<Params>>(
  resource: WithoutQuery<ResourceResult<Data, Params>>,
): ResourceResult<Data, Params> => resource as ResourceResult<Data, Params>;

export const loaded = <Data, Params extends QueryParams<Params>>(
  data: Data,
): ResourceResult<Data, Params> =>
  fakeResource<Data, Params>({
    initialLoading: false,
    initialError: false,
    fetched: true,
    fetching: false,
    data,
    meta: { total: 0 },
    error: undefined,
  });

export const loading = <
  Data,
  Params extends QueryParams<Params>,
>(): ResourceResult<Data, Params> =>
  fakeResource<Data, Params>({
    initialLoading: true,
    initialError: false,
    fetched: false,
    fetching: true,
    data: undefined,
    meta: undefined,
    error: undefined,
  });

export const failed = <
  Data,
  Params extends QueryParams<Params>,
>(): ResourceResult<Data, Params> =>
  fakeResource<Data, Params>({
    initialLoading: false,
    initialError: true,
    fetched: false,
    fetching: false,
    data: undefined,
    meta: undefined,
    error: new ResourcesServerError("UNEXPECTED_ERROR", "Could not load"),
  });
