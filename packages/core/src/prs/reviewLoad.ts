import {
  minSpreadReviewers,
  toPrStatsPeriodStart,
  toUtcDayString,
} from "@reviewflow/modules";
import type {
  PrStatsScope,
  ReviewLoad,
  ReviewLoadPoint,
  ReviewSpread,
} from "@reviewflow/modules";
import type { ReadPrStatsOptions } from "./prStats.ts";
import { reviewsByDateIndex } from "./prStatsIndexes.ts";
import type {
  PrStatsPipeline,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "./prStatsPipeline.ts";
import {
  buildScopeMatch,
  runPrStatsPipeline,
  selectsNothing,
} from "./prStatsPipeline.ts";
import { getRawPrsCollection } from "./prsCollection.ts";

const reviewedPath = "reviews.reviewed";

export interface ReviewsPipelineOptions {
  params: PrStatsReadParams;
  accountIds: readonly number[];
  /** absent: everyone's reviews */
  reviewerIds?: readonly number[];
  /** absent: of everyone's pull requests */
  authorIds?: readonly number[];
  /** accounts treated as bots, beside GitHub Apps */
  botUserIds: readonly number[];
}

const buildReviewsStages = ({
  params,
  accountIds,
  reviewerIds,
  authorIds,
  botUserIds,
}: ReviewsPipelineOptions): Record<string, unknown>[] => {
  const since = toPrStatsPeriodStart(params.from, params.granularity);
  const ofReviewers = reviewerIds ? { id: { $in: reviewerIds } } : {};
  return [
    {
      $match: {
        ...buildScopeMatch(params, { accountIds, creatorIds: authorIds }),
        [reviewedPath]: {
          $elemMatch: { firstSubmittedAt: { $gte: since }, ...ofReviewers },
        },
      },
    },
    {
      $project: { authorId: "$creator.id", review: `$${reviewedPath}` },
    },
    { $unwind: "$review" },
    {
      $match: {
        "review.firstSubmittedAt": { $gte: since },
        "review.type": { $ne: "Bot" },
        $and: [
          { "review.id": { $nin: botUserIds } },
          ...(reviewerIds ? [{ "review.id": { $in: reviewerIds } }] : []),
        ],
        // replying in a thread makes the author a reviewer
        $expr: { $ne: ["$review.id", "$authorId"] },
      },
    },
  ];
};

export const buildReviewsMadePipeline = (
  options: ReviewsPipelineOptions,
): PrStatsPipeline => ({
  stages: [
    ...buildReviewsStages(options),
    {
      $group: {
        _id: {
          period: {
            $dateTrunc: {
              date: "$review.firstSubmittedAt",
              unit: options.params.granularity,
              startOfWeek: "monday",
            },
          },
          reviewerId: "$review.id",
          isForReviewers: { $in: ["$authorId", options.reviewerIds ?? []] },
        },
        count: { $sum: 1 },
      },
    },
  ],
  hint: reviewsByDateIndex,
});

/** the reviews made by a reviewer in a period, by whom the pull requests are of */
export interface ReviewsMadeRow {
  _id: { period: Date; reviewerId: number; isForReviewers: boolean };
  count: number;
}

const sumCounts = (rows: readonly { count: number }[]): number =>
  rows.reduce((total, { count }) => total + count, 0);

const toPoints = (rows: readonly ReviewsMadeRow[]): ReviewLoadPoint[] =>
  [...Map.groupBy(rows, ({ _id }) => toUtcDayString(_id.period))]
    .map(([start, ofPeriod]) => ({
      start,
      reviews: sumCounts(ofPeriod),
      reviewers: new Set(ofPeriod.map(({ _id }) => _id.reviewerId)).size,
    }))
    .toSorted((a, b) => a.start.localeCompare(b.start));

/** `undefined` when there are too few reviewers for none to be told apart */
const toSpread = (
  rowsByReviewer: ReadonlyMap<number, readonly ReviewsMadeRow[]>,
  viewerId: number,
): ReviewSpread | undefined => {
  if (rowsByReviewer.size < minSpreadReviewers) return undefined;
  const reviewers = [...rowsByReviewer]
    .map(([reviewerId, rows]) => ({ reviewerId, count: sumCounts(rows) }))
    .toSorted((a, b) => b.count - a.count);
  const viewerIndex = reviewers.findIndex(
    ({ reviewerId }) => reviewerId === viewerId,
  );
  return {
    counts: reviewers.map(({ count }) => count),
    ...(viewerIndex === -1 ? {} : { viewerIndex }),
  };
};

export interface ToReviewLoadOptions {
  statsScope: PrStatsScope;
  viewerId: number;
  /** the reviews other people made of the viewer's pull requests */
  received: number;
  /** the members of the team */
  memberCount: number;
}

/** No id leaves the server: the client is only told which reviewer it is itself. */
export const toReviewLoad = (
  rows: readonly ReviewsMadeRow[],
  { statsScope, viewerId, received, memberCount }: ToReviewLoadOptions,
): ReviewLoad => {
  const rowsByReviewer = Map.groupBy(rows, ({ _id }) => _id.reviewerId);
  const spread =
    statsScope === "me" ? undefined : toSpread(rowsByReviewer, viewerId);
  return {
    scope: statsScope,
    reviews: sumCounts(rows),
    reviewers: rowsByReviewer.size,
    points: toPoints(rows),
    ...(statsScope === "me" ? { received } : {}),
    ...(statsScope === "team"
      ? {
          members: memberCount,
          outsideTeam: sumCounts(rows.filter(({ _id }) => !_id.isForReviewers)),
        }
      : {}),
    ...(spread ? { spread } : {}),
  };
};

export interface ReadReviewLoadOptions extends ReadPrStatsOptions {
  /** its `creatorIds` are the reviewers here */
  scope: ResolvedPrStatsScope;
  statsScope: PrStatsScope;
  viewerId: number;
  botUserIds: readonly number[];
}

/**
 * The reviews made by the people of `scope`, dated by their first submission
 * on a pull request. Fetches the pull requests reviewed in the range: an index
 * holding an array answers no query on its own.
 */
export const readReviewLoad = async ({
  mongoStores,
  params,
  scope,
  statsScope,
  viewerId,
  botUserIds,
}: ReadReviewLoadOptions): Promise<ReviewLoad> => {
  const memberCount = scope.creatorIds?.length ?? 0;
  const toLoad = (
    rows: readonly ReviewsMadeRow[],
    received: number,
  ): ReviewLoad =>
    toReviewLoad(rows, { statsScope, viewerId, received, memberCount });
  if (selectsNothing(params, scope)) return toLoad([], 0);

  const prs = await getRawPrsCollection(mongoStores);
  const { accountIds, creatorIds } = scope;
  const [rows, [receivedRow]] = await Promise.all([
    runPrStatsPipeline<ReviewsMadeRow>(
      prs,
      buildReviewsMadePipeline({
        params,
        accountIds,
        botUserIds,
        ...(creatorIds ? { reviewerIds: creatorIds } : {}),
      }),
    ),
    statsScope === "me"
      ? runPrStatsPipeline<{ count: number }>(prs, {
          stages: [
            ...buildReviewsStages({
              params,
              accountIds,
              botUserIds,
              authorIds: [viewerId],
            }),
            { $count: "count" },
          ],
        })
      : [],
  ]);
  return toLoad(rows, receivedRow?.count ?? 0);
};
