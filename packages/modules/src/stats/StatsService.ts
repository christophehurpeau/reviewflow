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

/** what a merged pull request reached, each timed from the day it was ready for review */
export type PrCycleStep = "approval" | "firstReview" | "merge";

export interface PrDelay {
  medianMs: number;
  /** the pull requests it is the median of, never 0 */
  count: number;
}

/** One UTC period. A period without a pull request to time is absent: see `toPrCycleTimesSeries`. */
export interface PrCycleTimesPoint extends PrDelay {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
}

/**
 * How long the pull requests merged in the range took to reach a step, by
 * merge date. One merged without reaching the step, or having reached it
 * before it was last ready for review, is left out of that step.
 */
export interface PrCycleTimes {
  step: PrCycleStep;
  /** of the whole range, which its periods' medians do not give; absent without a pull request to time */
  overall?: PrDelay;
  /** oldest first */
  points: PrCycleTimesPoint[];
}

export interface StatsService {
  queries: {
    /**
     * A paid feature. An `accountId` whose account does not have the paid
     * features is refused; without one, only the user's accounts having them
     * are counted, which may be none.
     */
    queryPrStats: ServiceQuery<PrStatsPoint[], QueryPrStatsParams>;
    /** as `queryPrStats`: one item per step, or none when nothing is in scope */
    queryPrCycleTimes: ServiceQuery<PrCycleTimes[], QueryPrStatsParams>;
  };
  operations: Record<string, never>;
}
