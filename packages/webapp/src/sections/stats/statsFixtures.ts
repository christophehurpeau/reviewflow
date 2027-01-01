import type {
  PrCycleStep,
  PrCycleTimes,
  PrCycleTimesPoint,
  PrReviewResults,
  PrStatsPoint,
  PrStatsSeriesPoint,
  ReviewLoad,
  ReviewLoadPoint,
  WaitingPr,
  WaitingPrs,
} from "@reviewflow/modules";
import {
  listPrStatsPeriodStarts,
  prCycleSteps,
  toNextPrStatsPeriodStart,
  toPrStatsPeriodStart,
  toPrStatsSeries,
  toUtcDayString,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-client";
import type { QueryParams } from "liwi-resources-client";
import type { ResourceResult } from "react-liwi";
import type { PrStatsPeriods } from "./StatsScreen.tsx";

export const today = new Date("2026-12-10T15:42:00.000Z");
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

/** the accounts the merged pull requests are split between */
const reviewflowId = 2;
const octoOrgId = 3;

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
      const inFirst = Math.ceil(merged * 0.6);
      const mergedByAccount: Record<number, number> = {
        [reviewflowId]: inFirst,
      };
      if (merged > inFirst) mergedByAccount[octoOrgId] = merged - inFirst;
      points.push({
        start: toUtcDayString(start),
        merged,
        mergedByAccount,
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

const hourMs = 60 * 60 * 1000;

/** what a step takes against the first review */
const stepScales: Record<PrCycleStep, number> = {
  firstReview: 1,
  approval: 4,
  merge: 9,
  mergeAfterApproval: 2,
};

/** a delay per period following a fixed wave, but for one period in 7 where nothing merged */
export const buildCycleTimes = (
  periods: PrStatsPeriods,
  scale = 1,
): PrCycleTimes[] =>
  prCycleSteps.map((step) => {
    const medianMs = 3.5 * hourMs * stepScales[step] * scale;
    return {
      step,
      overall: { medianMs, count: 93 },
      points: listPrStatsPeriodStarts(periods).flatMap(
        (start, index): PrCycleTimesPoint[] => {
          if (index % 7 === 4) return [];
          const hours = (((index * 5) % 9) + 1) * stepScales[step] * scale;
          return [{ start, medianMs: hours * hourMs, count: (index % 6) + 1 }];
        },
      ),
      bySize: {
        small: { medianMs: medianMs / 2, count: 51 },
        medium: { medianMs, count: 30 },
        large: { medianMs: medianMs * 3, count: 12 },
      },
    };
  });

export const buildReviewResults = (
  periods: PrStatsPeriods,
): PrReviewResults[] => {
  const pointsOf = (offset: number) =>
    listPrStatsPeriodStarts(periods).flatMap((start, index) =>
      index % 7 === 4
        ? []
        : [{ start, count: (index * offset) % 4, total: (index % 6) + 4 }],
    );
  return [
    {
      result: "sentBack",
      overall: { count: 26, total: 93 },
      timesSentBack: { once: 20, twice: 5, more: 1 },
      points: pointsOf(3),
    },
    {
      result: "noApproval",
      overall: { count: 7, total: 93 },
      points: pointsOf(2),
    },
    {
      result: "noReview",
      overall: { count: 0, total: 93 },
      points: pointsOf(0),
    },
  ];
};

const buildReviewLoadPoints = (periods: PrStatsPeriods): ReviewLoadPoint[] =>
  listPrStatsPeriodStarts(periods).map((start, index) => ({
    start,
    reviews: ((index * 7) % 11) + 2,
    reviewers: (index % 4) + 1,
  }));

/** nine people of ten made 100 reviews, the user 18 of them */
export const buildTeamReviewLoad = (periods: PrStatsPeriods): ReviewLoad => ({
  scope: "team",
  reviews: 100,
  reviewers: 9,
  members: 10,
  outsideTeam: 23,
  spread: { counts: [34, 21, 18, 9, 7, 5, 3, 2, 1], viewerIndex: 2 },
  points: buildReviewLoadPoints(periods),
});

export const buildMyReviewLoad = (periods: PrStatsPeriods): ReviewLoad => ({
  scope: "me",
  reviews: 24,
  reviewers: 1,
  received: 15,
  points: buildReviewLoadPoints(periods),
});

const dayMs = 24 * hourMs;

const buildWaitingPr = (number: number, waitDays: number): WaitingPr => {
  const readyAt = new Date(today.getTime() - waitDays * dayMs);
  return {
    _id: `pr-${number}`,
    orgLogin: "reviewflow",
    repoName: number % 2 === 0 ? "api" : "web",
    number,
    title:
      number % 2 === 0
        ? "feat(api): read the invoices of a customer by page"
        : "fix: keep the filters when the screen is rotated",
    url: `https://github.com/reviewflow/api/pull/${number}`,
    headRef: "feat/branch",
    headSha: "0123abc",
    isDraft: false,
    checks: {
      conclusion: "passed",
      runningCount: 0,
      failedNames: [],
    },
    lintFailed: false,
    statusLinks: [],
    labels: [],
    reviewState: "requested",
    approvedBy: [],
    changesRequestedBy: [],
    requestedReviewers: [{ id: 5, login: "grace" }],
    reRequestedReviewers: [],
    requestedTeams: [],
    assignees: [],
    creator: { id: 6, login: "linus" },
    unresolvedThreads: 0,
    openedAt: readyAt,
    canEnableAutoMerge: false,
    autoMergeSkipCi: null,
    isReadyToMerge: false,
    reviewersToAskAgain: [],
    readyAt,
    daysOffMs: waitDays > 4 ? 2 * dayMs : 0,
  };
};

export const waitingPrs: WaitingPrs = {
  scope: "team",
  prs: [
    buildWaitingPr(412, 9.2),
    buildWaitingPr(437, 3.4),
    buildWaitingPr(440, 0.2),
  ],
  total: 5,
  notReadable: 2,
};

export const noWaitingPrs: WaitingPrs = {
  scope: "team",
  prs: [],
  total: 0,
  notReadable: 0,
};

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
