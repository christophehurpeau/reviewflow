import type { ReadPrStatsOptions } from "./prStats.ts";
import { mergedPrFactsIndex, mergedPrsFilter } from "./prStatsIndexes.ts";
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

/** What the stats take from a merged pull request; `null` or absent is unknown, or never happened. */
export interface MergedPrFacts {
  accountId: number;
  closedAt: Date;
  readyAt?: Date | null;
  firstReviewedAt?: Date | null;
  approvedAt?: Date | null;
  /** how many of its commits someone requested changes on */
  sentBackCount?: number | null;
  /** added and deleted */
  changedLines?: number | null;
}

/** Only reads keys of `mergedPrFactsIndex`: a field added here has to be added there. */
export const buildMergedPrFactsPipeline = (
  params: PrStatsReadParams,
  scope: ResolvedPrStatsScope,
): PrStatsPipeline => ({
  stages: [
    {
      $match: {
        ...buildScopeMatch(params, scope),
        ...mergedPrsFilter,
        ...buildPeriodStages(params, endedPaths).match,
      },
    },
    {
      $project: {
        _id: 0,
        accountId: "$account.id",
        closedAt: "$flowDates.closedAt",
        readyAt: "$flowDates.readyAt",
        firstReviewedAt: "$flowDates.firstReviewedAt",
        approvedAt: "$flowDates.approvedAt",
        sentBackCount: "$sentBackCount",
        changedLines: {
          $add: [
            "$changesInformation.additions",
            "$changesInformation.deletions",
          ],
        },
      },
    },
  ],
  ...toHint(scope, mergedPrFactsIndex),
});

/** The pull requests of `scope` merged in the range, and those of nobody else. */
export const readMergedPrFacts = async ({
  mongoStores,
  params,
  scope,
}: ReadPrStatsOptions): Promise<MergedPrFacts[]> => {
  if (selectsNothing(params, scope)) return [];
  return runPrStatsPipeline<MergedPrFacts>(
    await getRawPrsCollection(mongoStores),
    buildMergedPrFactsPipeline(params, scope),
  );
};
