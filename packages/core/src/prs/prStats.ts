import {
  toUtcDayStart,
  toUtcDayString,
  toUtcWeekStart,
} from "@reviewflow/modules";
import type {
  PrOutcome,
  PrStatsGranularity,
  PrStatsPoint,
} from "@reviewflow/modules";
import type { MongoStores, ReviewflowPr } from "../mongo.ts";
import { prStatsIndexes } from "./prStatsIndexes.ts";
import { getRawPrsCollection } from "./prsCollection.ts";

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

export interface PrStatsPipelines {
  /** closed pull requests, by ending period and `isMerged` */
  ended: PrStatsPipeline;
  /** every pull request, by opening period, `isClosed` and `isMerged` */
  opened: PrStatsPipeline;
}

/*
 * Each pipeline only reads keys of its index (`prStatsIndexes`), so mongo
 * answers from the index without fetching a document. A field added here has
 * to be added to the index.
 */

const endedPaths = { week: "statsEndedWeek", date: "flowDates.closedAt" };
const openedPaths = { week: "statsOpenedWeek", date: "flowDates.createdAt" };

const buildScopeMatch = (
  { repoIds, includeBots }: PrStatsReadParams,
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
const buildPeriodStages = (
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
const toHint = (
  { creatorIds }: ResolvedPrStatsScope,
  index: Record<string, 1>,
): Pick<PrStatsPipeline, "hint"> =>
  creatorIds?.length === 1 ? {} : { hint: index };

export const buildPrStatsPipelines = (
  params: PrStatsReadParams,
  scope: ResolvedPrStatsScope,
): PrStatsPipelines => {
  const scopeMatch = buildScopeMatch(params, scope);
  const ended = buildPeriodStages(params, endedPaths);
  const opened = buildPeriodStages(params, openedPaths);

  return {
    ended: {
      stages: [
        { $match: { ...scopeMatch, ...ended.match } },
        {
          $group: {
            _id: { period: ended.period, isMerged: "$isMerged" },
            count: { $sum: 1 },
          },
        },
      ],
      ...toHint(scope, prStatsIndexes.ended),
    },
    opened: {
      stages: [
        { $match: { ...scopeMatch, ...opened.match } },
        {
          $group: {
            _id: {
              period: opened.period,
              isClosed: "$isClosed",
              isMerged: "$isMerged",
            },
            count: { $sum: 1 },
          },
        },
      ],
      ...toHint(scope, prStatsIndexes.opened),
    },
  };
};

type PrOutcomeFacts = Partial<Pick<ReviewflowPr, "isClosed" | "isMerged">>;

/** `isMerged` unknown on a closed pull request: counted as closed, not merged */
export const toPrOutcome = ({
  isClosed,
  isMerged,
}: PrOutcomeFacts): PrOutcome => {
  if (isClosed === false) return "open";
  return isMerged === true ? "merged" : "closed";
};

export interface PrStatsGroupRow {
  _id: PrOutcomeFacts & { period: Date };
  count: number;
}

export interface PrStatsGroupRows {
  ended: readonly PrStatsGroupRow[];
  opened: readonly PrStatsGroupRow[];
}

const createEmptyPoint = (start: string): PrStatsPoint => ({
  start,
  merged: 0,
  closed: 0,
  opened: { merged: 0, closed: 0, open: 0 },
});

/** One point per period either pipeline found something in, oldest first. */
export const toPrStatsPoints = ({
  ended,
  opened,
}: PrStatsGroupRows): PrStatsPoint[] => {
  const pointsByStart = new Map<string, PrStatsPoint>();
  const pointOf = (period: Date): PrStatsPoint => {
    const start = toUtcDayString(period);
    const point = pointsByStart.get(start) ?? createEmptyPoint(start);
    pointsByStart.set(start, point);
    return point;
  };

  for (const { _id, count } of ended) {
    pointOf(_id.period)[_id.isMerged === true ? "merged" : "closed"] += count;
  }
  for (const { _id, count } of opened) {
    pointOf(_id.period).opened[toPrOutcome(_id)] += count;
  }

  return [...pointsByStart.values()].toSorted((a, b) =>
    a.start.localeCompare(b.start),
  );
};

const selectsNothing = (
  { repoIds }: PrStatsReadParams,
  { accountIds, creatorIds }: ResolvedPrStatsScope,
): boolean =>
  accountIds.length === 0 || creatorIds?.length === 0 || repoIds?.length === 0;

export interface ReadPrStatsOptions {
  mongoStores: Pick<MongoStores, "connection">;
  params: PrStatsReadParams;
  scope: ResolvedPrStatsScope;
}

/**
 * Counts the pull requests of `scope`, and of nobody else: the caller resolves
 * the scope from who is asking. Only the periods something happened in are
 * returned, see `toPrStatsSeries`.
 */
export const readPrStats = async ({
  mongoStores,
  params,
  scope,
}: ReadPrStatsOptions): Promise<PrStatsPoint[]> => {
  if (selectsNothing(params, scope)) return [];

  const prs = await getRawPrsCollection(mongoStores);
  const pipelines = buildPrStatsPipelines(params, scope);
  const run = ({ stages, hint }: PrStatsPipeline): Promise<PrStatsGroupRow[]> =>
    prs.aggregate<PrStatsGroupRow>(stages, hint ? { hint } : {}).toArray();
  const [ended, opened] = await Promise.all([
    run(pipelines.ended),
    run(pipelines.opened),
  ]);
  return toPrStatsPoints({ ended, opened });
};
