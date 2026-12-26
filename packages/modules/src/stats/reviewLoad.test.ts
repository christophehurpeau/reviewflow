import { describe, expect, it } from "vitest";
import type { ReviewLoad } from "./StatsService.ts";
import {
  countReviewersOfHalf,
  formatReviewLoadLabel,
  toReviewLoadSeries,
} from "./reviewLoad.ts";

describe("countReviewersOfHalf", () => {
  it.each([
    [[10, 2, 2, 2], 1],
    [[5, 5, 5, 5], 2],
    [[4, 3, 3, 3], 2],
    [[1, 1, 1, 1, 1], 3],
    [[], 0],
  ])("of %j is %d", (counts, expected) => {
    expect(countReviewersOfHalf(counts)).toBe(expected);
  });
});

describe("toReviewLoadSeries", () => {
  it("has every period, the ones without a review at zero", () => {
    expect(
      toReviewLoadSeries([{ start: "2026-12-08", reviews: 3, reviewers: 2 }], {
        granularity: "day",
        from: new Date("2026-12-07T00:00:00Z"),
        to: new Date("2026-12-08T12:00:00Z"),
      }),
    ).toEqual([
      { start: "2026-12-07", reviews: 0, reviewers: 0 },
      { start: "2026-12-08", reviews: 3, reviewers: 2 },
    ]);
  });
});

describe("formatReviewLoadLabel", () => {
  const load: ReviewLoad = {
    scope: "account",
    reviews: 24,
    reviewers: 5,
    points: [],
  };

  it("sets the reviews made against those received, for the user", () => {
    expect(
      formatReviewLoadLabel({
        ...load,
        scope: "me",
        reviewers: 1,
        received: 15,
      }),
    ).toBe("reviews made, 15 received");
  });

  it("counts the members of a team who reviewed, and what they did outside it", () => {
    expect(
      formatReviewLoadLabel({
        ...load,
        scope: "team",
        members: 9,
        outsideTeam: 6,
      }),
    ).toBe("reviews made by 5 of the 9 members, 6 for people outside the team");
  });

  it("counts the people of an account", () => {
    expect(formatReviewLoadLabel(load)).toBe("reviews made by 5 people");
    expect(formatReviewLoadLabel({ ...load, reviews: 1, reviewers: 1 })).toBe(
      "review made by 1 person",
    );
  });
});
