import type { ServiceQuery } from "liwi-resources-client";
import type { PrSummary } from "../prs/Pr.ts";

/** what became of a pull request: `open` while not closed, then `merged` or `closed` */
export type PrOutcome = "closed" | "merged" | "open";

export type PrStatsScope = "account" | "me" | "team";

export type PrStatsGranularity = "day" | "week";

export interface PrStatsScopeParams {
  /** `null` spans the user's own account and every org they belong to: scope `me` only */
  accountId: number | null;
  /** whose pull requests: the signed-in user's, a team's current members', everyone's */
  scope: PrStatsScope;
  /** required when `scope` is `team`, ignored otherwise */
  teamId?: number;
  /** absent: every repository; empty: none */
  repoIds?: number[];
  /** the pull requests of bots; ignored for the user's own, which are not a bot's */
  includeBots: boolean;
}

export interface QueryPrStatsParams extends PrStatsScopeParams {
  granularity: PrStatsGranularity;
  /** `YYYY-MM-DD`, UTC; clamped by `clampPrStatsFrom` */
  from: string;
}

export interface WorkingDaysParams {
  /** weekends, and the public holidays the account chose, do not count in a delay */
  workingDaysOnly: boolean;
}

export interface QueryPrCycleTimesParams
  extends QueryPrStatsParams, WorkingDaysParams {}

export interface QueryWaitingPrsParams
  extends PrStatsScopeParams, WorkingDaysParams {}

/** One UTC period. A period nothing happened in is absent: see `toPrStatsSeries`. */
export interface PrStatsPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  /** by merge date */
  merged: number;
  /** what `merged` adds up, by account id; one that merged nothing is absent */
  mergedByAccount: Record<number, number>;
  /** closed without being merged, by closing date */
  closed: number;
  /** by opening date, whatever became of them since */
  opened: Record<PrOutcome, number>;
}

/**
 * What a merged pull request went through: each step is timed from the day it
 * was ready for review, `mergeAfterApproval` from its approval.
 */
export type PrCycleStep =
  | "approval"
  | "firstReview"
  | "merge"
  | "mergeAfterApproval";

/** by lines added and deleted, see `toPrSize` */
export type PrSize = "large" | "medium" | "small";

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
  /** of the whole range; a size without a pull request to time is absent */
  bySize: Partial<Record<PrSize, PrDelay>>;
}

/**
 * How a pull request was merged: with nobody but its author and bots having
 * reviewed it, without an approval standing, or after changes were requested.
 */
export type PrReviewResult = "noApproval" | "noReview" | "sentBack";

export interface PrShare {
  count: number;
  /** the merged pull requests it is a share of, never 0 */
  total: number;
}

export interface PrReviewResultPoint extends PrShare {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
}

export interface TimesSentBack {
  once: number;
  twice: number;
  more: number;
}

export interface PrReviewResults {
  result: PrReviewResult;
  /** of the whole range; absent when nothing was merged */
  overall?: PrShare;
  /** `sentBack` only: the pull requests sent back once, twice, and more */
  timesSentBack?: TimesSentBack;
  /** by merge date, oldest first; a period nothing was merged in is absent */
  points: PrReviewResultPoint[];
}

export interface ReviewLoadPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  reviews: number;
  /** how many people made them */
  reviewers: number;
}

/** How the reviews are spread, nobody being named: see `minSpreadReviewers`. */
export interface ReviewSpread {
  /** the reviews of each reviewer, the most first */
  counts: number[];
  /** which of `counts` is the signed-in user's; absent when they reviewed nothing */
  viewerIndex?: number;
}

/**
 * The reviews made by the people of the scope, bots and authors left out. One
 * review is one person on one pull request, however many times they came back,
 * dated by the first time.
 */
export interface ReviewLoad {
  scope: PrStatsScope;
  reviews: number;
  reviewers: number;
  /** oldest first; a period without a review is absent */
  points: ReviewLoadPoint[];
  /** scope `me`: the reviews other people made of the user's pull requests */
  received?: number;
  /** scope `team`: the members of the team, reviewers or not */
  members?: number;
  /** scope `team`: the reviews made of the pull requests of people outside it */
  outsideTeam?: number;
  /** absent for `me`, and with fewer reviewers than `minSpreadReviewers` */
  spread?: ReviewSpread;
}

export interface WaitingPr extends PrSummary {
  readyAt: Date;
  /** what of the wait does not count: 0 unless `workingDaysOnly` */
  daysOffMs: number;
}

/** The open pull requests ready for a review no person has started. */
export interface WaitingPrs {
  scope: PrStatsScope;
  /** the longest waiting first, up to `maxWaitingPrs` */
  prs: WaitingPr[];
  total: number;
  /**
   * among those, how many are in repositories GitHub does not show the user:
   * counted, never listed
   */
  notReadable: number;
}

/** The days left out of the delays of an account. */
export interface StatsCalendar {
  accountId: number;
  /** the name of the country, and region, whose public holidays are; absent: weekends only */
  publicHolidaysOf?: string;
}

export interface QueryStatsCalendarsParams {
  /** `null`: every account of the user */
  accountId: number | null;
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
    queryPrCycleTimes: ServiceQuery<PrCycleTimes[], QueryPrCycleTimesParams>;
    /** as `queryPrStats`: one item per result, or none when nothing is in scope */
    queryPrReviewResults: ServiceQuery<PrReviewResults[], QueryPrStatsParams>;
    /** as `queryPrStats`, the scope being the reviewers': one item, or none when nothing is in scope */
    queryReviewLoad: ServiceQuery<ReviewLoad[], QueryPrStatsParams>;
    /** as `queryPrStats`: one item, or none when nothing is in scope */
    queryWaitingPrs: ServiceQuery<WaitingPrs[], QueryWaitingPrsParams>;
    queryStatsCalendars: ServiceQuery<
      StatsCalendar[],
      QueryStatsCalendarsParams
    >;
  };
  operations: Record<string, never>;
}
