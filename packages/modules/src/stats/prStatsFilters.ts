import type { PrStatsGranularity, PrStatsScope } from "./StatsService.ts";
import { prStatsMaxDaysPerDay } from "./prStatsRange.ts";
import type { UrlParam } from "./urlParams.ts";
import { allUrlValuesOf, firstUrlValueOf } from "./urlParams.ts";

export type PrStatsRange = "12m" | "30d" | "6m" | "7d" | "90d";

interface PrStatsRangeSpan {
  days: number;
  months: number;
}

const rangeSpans: Record<PrStatsRange, PrStatsRangeSpan> = {
  "7d": { days: 7, months: 0 },
  "30d": { days: 30, months: 0 },
  "90d": { days: 90, months: 0 },
  "6m": { days: 0, months: 6 },
  "12m": { days: 0, months: 12 },
};

/** shortest first */
export const prStatsRanges: readonly PrStatsRange[] = [
  "7d",
  "30d",
  "90d",
  "6m",
  "12m",
];

/** the longest one both granularities can show */
export const defaultPrStatsRange: PrStatsRange = "90d";

const isPrStatsRange = (value: string): value is PrStatsRange =>
  Object.hasOwn(rangeSpans, value);

/** the day a range starts on, as of `now` */
export const getPrStatsRangeFrom = (range: PrStatsRange, now: Date): Date => {
  const { days, months } = rangeSpans[range];
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - months,
      now.getUTCDate() - days,
    ),
  );
};

/** the server reads no further back per day: see `clampPrStatsFrom` */
export const isPrStatsPerDayAvailable = (range: PrStatsRange): boolean => {
  const { days, months } = rangeSpans[range];
  return months === 0 && days <= prStatsMaxDaysPerDay;
};

/** a week has too few periods per week to be a series */
export const isPrStatsPerWeekAvailable = (range: PrStatsRange): boolean =>
  range !== "7d";

/** `granularity`, or the other one when the range cannot show it */
const toAvailableGranularity = (
  granularity: PrStatsGranularity,
  range: PrStatsRange,
): PrStatsGranularity => {
  if (!isPrStatsPerWeekAvailable(range)) return "day";
  return isPrStatsPerDayAvailable(range) ? granularity : "week";
};

/** What the stats screen keeps in its url, beside the account. */
export interface PrStatsFilters {
  scope: PrStatsScope;
  /** slug of the team: set when, and only when, `scope` is `team` */
  team?: string;
  /** names of repositories of the account; none is every repository */
  repos: string[];
  granularity: PrStatsGranularity;
  range: PrStatsRange;
  includeBots: boolean;
  /** weekends and public holidays do not count in the delays */
  workingDaysOnly: boolean;
}

export const defaultPrStatsFilters: PrStatsFilters = {
  scope: "me",
  repos: [],
  granularity: "week",
  range: defaultPrStatsRange,
  includeBots: false,
  workingDaysOnly: true,
};

export interface PrStatsFilterParams {
  scope?: UrlParam;
  team?: UrlParam;
  repo?: UrlParam;
  by?: UrlParam;
  range?: UrlParam;
  bots?: UrlParam;
  days?: UrlParam;
}

const everyDayParam = "all";

const parseScope = (
  scope: string | undefined,
  team: string | undefined,
): PrStatsScope => {
  if (scope === "account") return "account";
  return scope === "team" && team !== undefined ? "team" : "me";
};

/** a value no longer understood falls back to its default, so a stale link still shows something */
export const parsePrStatsFilters = (
  params: PrStatsFilterParams,
): PrStatsFilters => {
  const scopeParam = firstUrlValueOf(params.scope);
  const team = scopeParam === "team" ? firstUrlValueOf(params.team) : undefined;
  const rangeParam = firstUrlValueOf(params.range);
  const range =
    rangeParam !== undefined && isPrStatsRange(rangeParam)
      ? rangeParam
      : defaultPrStatsRange;
  const granularity = firstUrlValueOf(params.by) === "day" ? "day" : "week";

  return {
    scope: parseScope(scopeParam, team),
    ...(team === undefined ? {} : { team }),
    repos: allUrlValuesOf(params.repo),
    granularity: toAvailableGranularity(granularity, range),
    range,
    includeBots: firstUrlValueOf(params.bots) === "1",
    workingDaysOnly: firstUrlValueOf(params.days) !== everyDayParam,
  };
};

/**
 * The filters written as url parameters. A default is `undefined` rather than
 * left out: `setParams` merges into the url, so a parameter no longer set has
 * to be unset.
 */
export const toPrStatsFilterParams = ({
  scope,
  team,
  repos,
  granularity,
  range,
  includeBots,
  workingDaysOnly,
}: PrStatsFilters): Record<
  keyof PrStatsFilterParams,
  string[] | string | undefined
> => ({
  scope: scope === "me" ? undefined : scope,
  team: scope === "team" ? team : undefined,
  repo: repos.length > 0 ? repos : undefined,
  by: granularity === "day" ? "day" : undefined,
  range: range === defaultPrStatsRange ? undefined : range,
  bots: includeBots ? "1" : undefined,
  days: workingDaysOnly ? undefined : everyDayParam,
});

/** Teams and repositories belong to an account: another one, or none, forgets them. */
export const prStatsFiltersForAccount = (
  filters: PrStatsFilters,
  accountLogin: string | undefined,
): PrStatsFilters => ({
  scope:
    accountLogin === undefined || filters.scope === "team"
      ? "me"
      : filters.scope,
  repos: [],
  granularity: filters.granularity,
  range: filters.range,
  includeBots: filters.includeBots,
  workingDaysOnly: filters.workingDaysOnly,
});

/** A granularity the range cannot show gives way to the other, the range being what was just picked. */
export const prStatsFiltersForRange = (
  filters: PrStatsFilters,
  range: PrStatsRange,
): PrStatsFilters => ({
  ...filters,
  range,
  granularity: toAvailableGranularity(filters.granularity, range),
});
