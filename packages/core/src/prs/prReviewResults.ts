import { prReviewResults } from "@reviewflow/modules";
import type {
  PrReviewResult,
  PrReviewResults,
  PrShare,
  PrStatsGranularity,
  TimesSentBack,
} from "@reviewflow/modules";
import { groupByPeriod } from "./groupByPeriod.ts";
import type { MergedPrFacts } from "./mergedPrFacts.ts";

const happenedBeforeMerge = (
  date: Date | null | undefined,
  { closedAt }: MergedPrFacts,
): boolean => !!date && date <= closedAt;

const hasResult: Record<PrReviewResult, (facts: MergedPrFacts) => boolean> = {
  sentBack: ({ sentBackCount }) => !!sentBackCount,
  noApproval: (facts) => !happenedBeforeMerge(facts.approvedAt, facts),
  noReview: (facts) => !happenedBeforeMerge(facts.firstReviewedAt, facts),
};

const toShare = (
  mergedPrs: readonly MergedPrFacts[],
  result: PrReviewResult,
): PrShare => ({
  count: mergedPrs.filter(hasResult[result]).length,
  total: mergedPrs.length,
});

const toTimesSentBack = (
  mergedPrs: readonly MergedPrFacts[],
): TimesSentBack => {
  const countWhere = (matches: (count: number) => boolean): number =>
    mergedPrs.filter(({ sentBackCount }) => matches(sentBackCount ?? 0)).length;
  return {
    once: countWhere((count) => count === 1),
    twice: countWhere((count) => count === 2),
    more: countWhere((count) => count > 2),
  };
};

/** One item per result, in the order of `prReviewResults`. */
export const toPrReviewResults = (
  mergedPrs: readonly MergedPrFacts[],
  granularity: PrStatsGranularity,
): PrReviewResults[] => {
  const periods = groupByPeriod(
    mergedPrs,
    granularity,
    ({ closedAt }) => closedAt,
  );
  return prReviewResults.map((result) => ({
    result,
    ...(mergedPrs.length > 0 ? { overall: toShare(mergedPrs, result) } : {}),
    ...(result === "sentBack"
      ? { timesSentBack: toTimesSentBack(mergedPrs) }
      : {}),
    points: periods.map(({ start, items }) => ({
      start,
      ...toShare(items, result),
    })),
  }));
};
