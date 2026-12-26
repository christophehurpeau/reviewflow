import { prCycleSteps, prSizes, toPrSize } from "@reviewflow/modules";
import type {
  PrCycleStep,
  PrCycleTimes,
  PrDelay,
  PrSize,
  PrStatsGranularity,
} from "@reviewflow/modules";
import { groupByPeriod } from "./groupByPeriod.ts";
import type { MergedPrFacts } from "./mergedPrFacts.ts";
import type { MeasureAccountDelay } from "./statsAccounts.ts";

interface StepDates {
  start: Date | null | undefined;
  end: Date | null | undefined;
}

const latest = (a: Date, b: Date): Date => (a > b ? a : b);

const stepDates: Record<PrCycleStep, (facts: MergedPrFacts) => StepDates> = {
  firstReview: ({ readyAt, firstReviewedAt }) => ({
    start: readyAt,
    end: firstReviewedAt,
  }),
  approval: ({ readyAt, approvedAt }) => ({ start: readyAt, end: approvedAt }),
  merge: ({ readyAt, closedAt }) => ({ start: readyAt, end: closedAt }),
  // approved as a draft, it could not be merged before it was ready
  mergeAfterApproval: ({ readyAt, approvedAt, closedAt }) => ({
    start: readyAt && approvedAt && latest(readyAt, approvedAt),
    end: closedAt,
  }),
};

interface TimedPr {
  closedAt: Date;
  size?: PrSize;
  delayMs: number;
}

/**
 * Left out rather than counted as 0 when the step came before the pull request
 * was last ready (reviewed as a draft, or before a return to draft): what it
 * waited is unknown. A step reached after the merge did not hold it.
 */
const timeStep = (
  facts: MergedPrFacts,
  step: PrCycleStep,
  measureDelay: MeasureAccountDelay,
): TimedPr | undefined => {
  const { start, end } = stepDates[step](facts);
  if (!start || !end || end < start || end > facts.closedAt) return undefined;
  return {
    closedAt: facts.closedAt,
    ...(facts.changedLines == null
      ? {}
      : { size: toPrSize(facts.changedLines) }),
    delayMs: measureDelay(facts.accountId, start, end),
  };
};

/**
 * A median and not a mean: one pull request left open for months would hide
 * every other.
 */
const toPrDelay = (timedPrs: readonly TimedPr[]): PrDelay | undefined => {
  if (timedPrs.length === 0) return undefined;
  const sorted = timedPrs
    .map(({ delayMs }) => delayMs)
    .toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  const lower = sorted[Math.ceil(middle) - 1]!;
  const upper = sorted[Math.floor(middle)]!;
  return { medianMs: Math.round((lower + upper) / 2), count: sorted.length };
};

const toDelaysBySize = (timedPrs: readonly TimedPr[]): PrCycleTimes["bySize"] =>
  Object.fromEntries(
    prSizes.flatMap((size) => {
      const delay = toPrDelay(timedPrs.filter((pr) => pr.size === size));
      return delay ? [[size, delay]] : [];
    }),
  );

export interface ToPrCycleTimesOptions {
  granularity: PrStatsGranularity;
  measureDelay: MeasureAccountDelay;
}

/** One item per step, in the order of `prCycleSteps`. */
export const toPrCycleTimes = (
  mergedPrs: readonly MergedPrFacts[],
  { granularity, measureDelay }: ToPrCycleTimesOptions,
): PrCycleTimes[] =>
  prCycleSteps.map((step) => {
    const timedPrs = mergedPrs.flatMap(
      (facts) => timeStep(facts, step, measureDelay) ?? [],
    );
    const overall = toPrDelay(timedPrs);
    return {
      step,
      ...(overall ? { overall } : {}),
      points: groupByPeriod(
        timedPrs,
        granularity,
        ({ closedAt }) => closedAt,
      ).flatMap(({ start, items }) => {
        const delay = toPrDelay(items);
        return delay ? [{ start, ...delay }] : [];
      }),
      bySize: toDelaysBySize(timedPrs),
    };
  });
