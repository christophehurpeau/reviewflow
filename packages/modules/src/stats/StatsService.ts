import type { ServiceQuery } from "liwi-resources-client";

/** what became of a pull request: `open` while not closed, then `merged` or `closed` */
export type PrOutcome = "closed" | "merged" | "open";

export type PrStatsScope = "account" | "me" | "team";

export type PrStatsGranularity = "day" | "week";

export interface QueryPrStatsParams {
  /** `null` spans the user's own account and every org they belong to: scope `me` only */
  accountId: number | null;
  /** whose pull requests: the signed-in user's, a team's current members', everyone's */
  scope: PrStatsScope;
  /** required when `scope` is `team`, ignored otherwise */
  teamId?: number;
  /** absent: every repository; empty: none */
  repoIds?: number[];
  /** ignored when `scope` is `me` */
  includeBots: boolean;
  granularity: PrStatsGranularity;
  /** `YYYY-MM-DD`, UTC; clamped by `clampPrStatsFrom` */
  from: string;
}

/** One UTC period. A period nothing happened in is absent: see `toPrStatsSeries`. */
export interface PrStatsPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  /** by merge date */
  merged: number;
  /** closed without being merged, by closing date */
  closed: number;
  /** by opening date, whatever became of them since */
  opened: Record<PrOutcome, number>;
}

export interface StatsService {
  queries: {
    /**
     * A paid feature. An `accountId` whose account does not have the paid
     * features is refused; without one, only the user's accounts having them
     * are counted, which may be none.
     */
    queryPrStats: ServiceQuery<PrStatsPoint[], QueryPrStatsParams>;
  };
  operations: Record<string, never>;
}
