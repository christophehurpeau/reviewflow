import type { ReviewflowPr } from "../mongo.ts";
import type { ReadPrStatsOptions } from "./prStats.ts";
import type { PrStatsReadParams } from "./prStatsPipeline.ts";
import { buildScopeMatch } from "./prStatsPipeline.ts";
import { getRawPrsCollection } from "./prsCollection.ts";

export interface FindWaitingPrsOptions extends Omit<
  ReadPrStatsOptions,
  "params"
> {
  params: Pick<PrStatsReadParams, "includeBots" | "repoIds">;
}

type WithReadyAt = ReviewflowPr & { flowDates: { readyAt: Date } };

/**
 * The open pull requests of `scope` ready for a review no person has made, the
 * longest waiting first. One approved without it, by reviewflow, waits for
 * nobody.
 */
export const findWaitingPrs = async ({
  mongoStores,
  params,
  scope,
}: FindWaitingPrsOptions): Promise<WithReadyAt[]> => {
  const prs = await getRawPrsCollection(mongoStores);
  return prs
    .find({
      ...buildScopeMatch(params, scope),
      isClosed: false,
      isDraft: false,
      reviewState: { $ne: "approved" },
      "flowDates.readyAt": { $type: "date" },
      "flowDates.firstReviewedAt": null,
    })
    .sort({ "flowDates.readyAt": 1 })
    .toArray() as Promise<WithReadyAt[]>;
};
