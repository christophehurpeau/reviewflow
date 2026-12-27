import { toUtcDayStart, toUtcWeekStart } from "@reviewflow/modules";
import type { PrStatsGranularity } from "@reviewflow/modules";
import type { RawPrsCollection } from "./prsCollection.ts";

/** Whose pull requests are counted, once the caller has proved who may read them. */
export interface ResolvedPrStatsScope {
  accountIds: readonly number[];
  /** absent: everyone in the accounts */
  creatorIds?: readonly number[];
}

export interface PrStatsReadParams {
  granularity: PrStatsGranularity;
  /** per week, the whole week holding this day is read */
  from: Date;
  /** absent: every repository */
  repoIds?: readonly number[];
  includeBots: boolean;
}

export interface PrStatsPipeline {
  stages: Record<string, unknown>[];
  /** absent: left to the query planner */
  hint?: Record<string, 1>;
}

/*
 * Each pipeline only reads keys of its index (`prStatsIndexes`), so mongo
 * answers from the index without fetching a document. A field added here has
 * to be added to the index.
 */

export const endedPaths = {
  week: "statsEndedWeek",
  date: "flowDates.closedAt",
};
export const openedPaths = {
  week: "statsOpenedWeek",
  date: "flowDates.createdAt",
};

export const buildScopeMatch = (
  { repoIds, includeBots }: Pick<PrStatsReadParams, "includeBots" | "repoIds">,
  { accountIds, creatorIds }: ResolvedPrStatsScope,
): Record<string, unknown> => ({
  "account.id": { $in: accountIds },
  ...(repoIds ? { "repo.id": { $in: repoIds } } : {}),
  ...(creatorIds ? { "creator.id": { $in: creatorIds } } : {}),
  ...(includeBots ? {} : { "creator.type": { $ne: "Bot" } }),
});

interface PeriodPaths {
  week: string;
  date: string;
}

/**
 * The range is always read on the stored week, which is what the index is
 * sorted by. Per day, the date itself then drops the days of the first week
 * before `from`, and a date is truncated per document: affordable on the 90
 * days this granularity is limited to.
 */
export const buildPeriodStages = (
  { granularity, from }: PrStatsReadParams,
  paths: PeriodPaths,
): { match: Record<string, unknown>; period: unknown } => {
  const weekMatch = { [paths.week]: { $gte: toUtcWeekStart(from) } };
  if (granularity === "week") {
    return { match: weekMatch, period: `$${paths.week}` };
  }
  return {
    match: { ...weekMatch, [paths.date]: { $gte: toUtcDayStart(from) } },
    period: { $dateTrunc: { date: `$${paths.date}`, unit: "day" } },
  };
};

/**
 * The stats index is forced, except for one creator: left alone, the planner
 * settles on an index that fetches every document it counts (seen on mongod
 * 7.0.37 with 100 000 pull requests: the whole account for everyone, 28 ms
 * against 19 for a team of 10). One creator is the case it gets right, the
 * index on creators reading that person's pull requests and no other.
 */
export const toHint = (
  { creatorIds }: ResolvedPrStatsScope,
  index: Record<string, 1>,
): Pick<PrStatsPipeline, "hint"> =>
  creatorIds?.length === 1 ? {} : { hint: index };

export const selectsNothing = (
  { repoIds }: PrStatsReadParams,
  { accountIds, creatorIds }: ResolvedPrStatsScope,
): boolean =>
  accountIds.length === 0 || creatorIds?.length === 0 || repoIds?.length === 0;

/** an aggregation nobody waits for any more must not go on in mongo */
const maxPipelineMs = 30_000;

export const runPrStatsPipeline = <Row extends object>(
  prs: RawPrsCollection,
  { stages, hint }: PrStatsPipeline,
): Promise<Row[]> =>
  prs
    .aggregate<Row>(stages, {
      maxTimeMS: maxPipelineMs,
      ...(hint ? { hint } : {}),
    })
    .toArray();
