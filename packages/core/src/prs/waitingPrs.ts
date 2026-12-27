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

/** what tells whether a reader may see it, and how long it waits */
export interface WaitingPrRef extends Pick<ReviewflowPr, "_id"> {
  account: Pick<ReviewflowPr["account"], "id" | "login">;
  repo: Pick<ReviewflowPr["repo"], "id" | "name">;
}

const maxTimeMs = 10_000;

/**
 * The open pull requests of `scope` ready for a review no person has made, the
 * longest waiting first. One approved without it, by reviewflow, waits for
 * nobody.
 */
export const findWaitingPrs = async ({
  mongoStores,
  params,
  scope,
}: FindWaitingPrsOptions): Promise<WaitingPrRef[]> => {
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
    .project<WaitingPrRef>({
      "account.id": 1,
      "account.login": 1,
      "repo.id": 1,
      "repo.name": 1,
    })
    .maxTimeMS(maxTimeMs)
    .sort({ "flowDates.readyAt": 1 })
    .toArray();
};

/** in the order of `ids`, without those deleted since */
export const readWaitingPrs = async (
  mongoStores: ReadPrStatsOptions["mongoStores"],
  ids: readonly ReviewflowPr["_id"][],
): Promise<WithReadyAt[]> => {
  if (ids.length === 0) return [];
  const prs = await getRawPrsCollection(mongoStores);
  const found = (await prs
    .find({ _id: { $in: [...ids] }, "flowDates.readyAt": { $type: "date" } })
    .toArray()) as WithReadyAt[];
  const prsById = new Map(found.map((pr) => [pr._id, pr]));
  return ids.map((id) => prsById.get(id)).filter((pr) => pr !== undefined);
};
