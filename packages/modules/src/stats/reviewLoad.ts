import type { ReviewLoad, ReviewLoadPoint } from "./StatsService.ts";
import type { PrStatsPeriodsRange } from "./utcPeriods.ts";
import { listPrStatsPeriodStarts } from "./utcPeriods.ts";

/** with fewer, the part of each could be told without a name */
export const minSpreadReviewers = 4;

/** every period of the range, oldest first, the ones without a review at zero */
export const toReviewLoadSeries = (
  points: readonly ReviewLoadPoint[],
  range: PrStatsPeriodsRange,
): ReviewLoadPoint[] => {
  const pointsByStart = new Map(points.map((point) => [point.start, point]));
  return listPrStatsPeriodStarts(range).map(
    (start) => pointsByStart.get(start) ?? { start, reviews: 0, reviewers: 0 },
  );
};

/** The fewest reviewers who made at least half of the reviews. `counts`: the most first. */
export const countReviewersOfHalf = (counts: readonly number[]): number => {
  const total = counts.reduce((sum, count) => sum + count, 0);
  let reviewed = 0;
  const lastIndex = counts.findIndex((count) => {
    reviewed += count;
    return reviewed * 2 >= total;
  });
  return lastIndex + 1;
};

const formatCount = (count: number, singular: string, plural: string): string =>
  `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;

export const formatReviews = (count: number): string =>
  formatCount(count, "review", "reviews");

/** what the reviews are, after their count */
export const formatReviewLoadLabel = ({
  scope,
  reviews,
  reviewers,
  received,
  members,
  outsideTeam,
}: ReviewLoad): string => {
  const noun = reviews === 1 ? "review" : "reviews";
  if (scope === "me") {
    return `${noun} made, ${(received ?? 0).toLocaleString("en-US")} received`;
  }
  if (scope === "team") {
    return `${noun} made by ${reviewers} of the ${formatCount(members ?? reviewers, "member", "members")}, ${(outsideTeam ?? 0).toLocaleString("en-US")} for people outside the team`;
  }
  return `${noun} made by ${formatCount(reviewers, "person", "people")}`;
};
