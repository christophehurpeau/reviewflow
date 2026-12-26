import type { PrCycleStep, PrCycleTimes, PrDelay } from "./StatsService.ts";
import type { PrStatsPeriodsRange } from "./utcPeriods.ts";
import { listPrStatsPeriodStarts } from "./utcPeriods.ts";

/** in the order a pull request goes through them */
export const prCycleSteps: readonly PrCycleStep[] = [
  "firstReview",
  "approval",
  "merge",
];

export interface PrCycleTimesSeriesPoint {
  /** `YYYY-MM-DD`, UTC: the Monday of the week, or the day */
  start: string;
  /** absent: no pull request to time, which is not a delay of 0 */
  delay?: PrDelay;
}

export interface PrCycleTimesSeries {
  step: PrCycleStep;
  overall?: PrDelay;
  /** every period of the range, oldest first */
  points: PrCycleTimesSeriesPoint[];
}

/** One series per step, in the order of `prCycleSteps`, whatever the server sent. */
export const toPrCycleTimesSeries = (
  cycleTimes: readonly PrCycleTimes[],
  range: PrStatsPeriodsRange,
): PrCycleTimesSeries[] => {
  const starts = listPrStatsPeriodStarts(range);

  return prCycleSteps.map((step) => {
    const times = cycleTimes.find((candidate) => candidate.step === step);
    const delaysByStart = new Map<string, PrDelay>(
      times?.points.map(({ start, medianMs, count }) => [
        start,
        { medianMs, count },
      ]),
    );
    return {
      step,
      overall: times?.overall,
      points: starts.map((start) => ({
        start,
        delay: delaysByStart.get(start),
      })),
    };
  });
};

const stepNames: Record<PrCycleStep, string> = {
  firstReview: "first review",
  approval: "approval",
  merge: "merge",
};

/** what a median times, after it: "from ready to merge, median of 12 merged pull requests" */
export const formatPrCycleStepLabel = (
  step: PrCycleStep,
  count: number,
): string =>
  `from ready to ${stepNames[step]}, median of ${count.toLocaleString("en-US")} merged pull ${count === 1 ? "request" : "requests"}`;
