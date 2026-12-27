import { toUtcDayString } from "@reviewflow/modules";
import type { PrOutcome, PrStatsPoint } from "@reviewflow/modules";
import type { MongoStores, ReviewflowPr } from "../mongo.ts";
import { prStatsIndexes } from "./prStatsIndexes.ts";
import type {
  PrStatsPipeline,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "./prStatsPipeline.ts";
import {
  buildPeriodStages,
  buildScopeMatch,
  endedPaths,
  openedPaths,
  runPrStatsPipeline,
  selectsNothing,
  toHint,
} from "./prStatsPipeline.ts";
import { getRawPrsCollection } from "./prsCollection.ts";

export interface PrStatsPipelines {
  /** closed pull requests, by ending period, `isMerged` and account */
  ended: PrStatsPipeline;
  /** every pull request, by opening period, `isClosed` and `isMerged` */
  opened: PrStatsPipeline;
}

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
            _id: {
              period: ended.period,
              isMerged: "$isMerged",
              accountId: "$account.id",
            },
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

export interface PrStatsEndedRow extends PrStatsGroupRow {
  _id: PrStatsGroupRow["_id"] & { accountId: number };
}

export interface PrStatsGroupRows {
  ended: readonly PrStatsEndedRow[];
  opened: readonly PrStatsGroupRow[];
}

const createEmptyPoint = (start: string): PrStatsPoint => ({
  start,
  merged: 0,
  mergedByAccount: {},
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
    const point = pointOf(_id.period);
    if (_id.isMerged === true) {
      const { accountId } = _id;
      point.merged += count;
      point.mergedByAccount[accountId] =
        (point.mergedByAccount[accountId] ?? 0) + count;
    } else {
      point.closed += count;
    }
  }
  for (const { _id, count } of opened) {
    pointOf(_id.period).opened[toPrOutcome(_id)] += count;
  }

  return [...pointsByStart.values()].toSorted((a, b) =>
    a.start.localeCompare(b.start),
  );
};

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
  const [ended, opened] = await Promise.all([
    runPrStatsPipeline<PrStatsEndedRow>(prs, pipelines.ended),
    runPrStatsPipeline<PrStatsGroupRow>(prs, pipelines.opened),
  ]);
  return toPrStatsPoints({ ended, opened });
};
