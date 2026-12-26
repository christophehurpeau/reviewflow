import { prCycleSteps, toUtcDayString } from "@reviewflow/modules";
import type { PrCycleStep, PrCycleTimes, PrDelay } from "@reviewflow/modules";
import type { ReadPrStatsOptions } from "./prStats.ts";
import { mergedPrsFilter, prCycleTimesIndex } from "./prStatsIndexes.ts";
import type {
  PrStatsPipeline,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "./prStatsPipeline.ts";
import {
  buildPeriodStages,
  buildScopeMatch,
  endedPaths,
  runPrStatsPipeline,
  selectsNothing,
  toHint,
} from "./prStatsPipeline.ts";
import { getRawPrsCollection } from "./prsCollection.ts";

const readyPath = "$flowDates.readyAt";
const mergedPath = `$${endedPaths.date}`;

const stepPaths: Record<PrCycleStep, string> = {
  firstReview: "$flowDates.firstReviewedAt",
  approval: "$flowDates.approvedAt",
  merge: mergedPath,
};

/**
 * Left out rather than counted as 0 when the step came before the pull request
 * was last ready (reviewed as a draft, or before a return to draft): what it
 * waited is unknown. A step reached after the merge did not hold it.
 */
const delayUntil = (stepPath: string): object => ({
  $cond: [
    {
      $and: [
        { $eq: [{ $type: readyPath }, "date"] },
        // a step never reached sorts before every date, so it fails here
        { $gte: [stepPath, readyPath] },
        { $lte: [stepPath, mergedPath] },
      ],
    },
    { $subtract: [stepPath, readyPath] },
    "$$REMOVE",
  ],
});

export const buildPrCycleTimesPipeline = (
  params: PrStatsReadParams,
  scope: ResolvedPrStatsScope,
): PrStatsPipeline => {
  const { match, period } = buildPeriodStages(params, endedPaths);
  return {
    stages: [
      {
        $match: {
          ...buildScopeMatch(params, scope),
          ...mergedPrsFilter,
          ...match,
        },
      },
      {
        $group: {
          _id: period,
          firstReview: { $push: delayUntil(stepPaths.firstReview) },
          approval: { $push: delayUntil(stepPaths.approval) },
          merge: { $push: delayUntil(stepPaths.merge) },
        },
      },
    ],
    ...toHint(scope, prCycleTimesIndex),
  };
};

/** The delays of the pull requests merged in a period, in milliseconds. */
export interface PrCycleTimesGroupRow extends Record<PrCycleStep, number[]> {
  _id: Date;
}

/**
 * Computed here: mongo has `$median` from 7.0 only, and approximates it. A
 * median and not a mean: one pull request left open for months would hide
 * every other.
 */
const toPrDelay = (delays: readonly number[]): PrDelay | undefined => {
  if (delays.length === 0) return undefined;
  const sorted = delays.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  const lower = sorted[Math.ceil(middle) - 1]!;
  const upper = sorted[Math.floor(middle)]!;
  return { medianMs: Math.round((lower + upper) / 2), count: sorted.length };
};

/** One item per step, in the order of `prCycleSteps`. */
export const toPrCycleTimes = (
  rows: readonly PrCycleTimesGroupRow[],
): PrCycleTimes[] => {
  const periods = rows.toSorted((a, b) => a._id.getTime() - b._id.getTime());

  return prCycleSteps.map((step) => {
    const overall = toPrDelay(periods.flatMap((row) => row[step]));
    return {
      step,
      ...(overall ? { overall } : {}),
      points: periods.flatMap((row) => {
        const delay = toPrDelay(row[step]);
        return delay ? [{ start: toUtcDayString(row._id), ...delay }] : [];
      }),
    };
  });
};

/**
 * How long the pull requests of `scope` merged in the range took, and those of
 * nobody else: the caller resolves the scope from who is asking.
 */
export const readPrCycleTimes = async ({
  mongoStores,
  params,
  scope,
}: ReadPrStatsOptions): Promise<PrCycleTimes[]> => {
  if (selectsNothing(params, scope)) return toPrCycleTimes([]);

  const prs = await getRawPrsCollection(mongoStores);
  return toPrCycleTimes(
    await runPrStatsPipeline<PrCycleTimesGroupRow>(
      prs,
      buildPrCycleTimesPipeline(params, scope),
    ),
  );
};
