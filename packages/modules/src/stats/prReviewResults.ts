import type {
  PrReviewResult,
  PrReviewResults,
  PrShare,
  TimesSentBack,
} from "./StatsService.ts";
import type { PrStatsPeriodsRange } from "./utcPeriods.ts";
import { listPrStatsPeriodStarts } from "./utcPeriods.ts";

export const prReviewResults: readonly PrReviewResult[] = [
  "sentBack",
  "noApproval",
  "noReview",
];

export interface PrReviewResultSeriesPoint {
  start: string;
  /** absent: nothing merged, which is not a share of 0 */
  share?: PrShare;
}

export interface PrReviewResultSeries {
  result: PrReviewResult;
  overall?: PrShare;
  timesSentBack?: TimesSentBack;
  /** every period of the range, oldest first */
  points: PrReviewResultSeriesPoint[];
}

/** One series per result, in the order of `prReviewResults`, whatever the server sent. */
export const toPrReviewResultsSeries = (
  results: readonly PrReviewResults[],
  range: PrStatsPeriodsRange,
): PrReviewResultSeries[] => {
  const starts = listPrStatsPeriodStarts(range);

  return prReviewResults.map((result) => {
    const read = results.find((candidate) => candidate.result === result);
    const sharesByStart = new Map<string, PrShare>(
      read?.points.map(({ start, count, total }) => [start, { count, total }]),
    );
    return {
      result,
      overall: read?.overall,
      timesSentBack: read?.timesSentBack,
      points: starts.map((start) => ({
        start,
        share: sharesByStart.get(start),
      })),
    };
  });
};

/** `28%`; a share that is not nothing, nor everything, never reads as such */
export const formatPrShare = ({ count, total }: PrShare): string => {
  const percent = (count / total) * 100;
  if (count > 0 && percent < 1) return "<1%";
  if (count < total && percent > 99) return ">99%";
  return `${Math.round(percent)}%`;
};

/** `20 once, 5 twice, 1 more often`, less what is none of them */
export const formatTimesSentBack = ({
  once,
  twice,
  more,
}: TimesSentBack): string =>
  [
    { count: once, times: "once" },
    { count: twice, times: "twice" },
    { count: more, times: "more often" },
  ]
    .filter(({ count }) => count > 0)
    .map(({ count, times }) => `${count.toLocaleString("en-US")} ${times}`)
    .join(", ");

const resultNames: Record<PrReviewResult, string> = {
  sentBack: "merged after changes were requested",
  noApproval: "merged without an approval",
  noReview: "merged without a review by someone else",
};

/** what a share counts, after it: "merged without an approval, 7 of 93 pull requests" */
export const formatPrReviewResultLabel = (
  result: PrReviewResult,
  { count, total }: PrShare,
): string =>
  `${resultNames[result]}, ${count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} pull ${total === 1 ? "request" : "requests"}`;
