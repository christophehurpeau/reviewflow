import { describe, expect, it } from "vitest";
import {
  formatPrReviewResultLabel,
  formatPrShare,
  formatTimesSentBack,
  toPrReviewResultsSeries,
} from "./prReviewResults.ts";

describe("toPrReviewResultsSeries", () => {
  it("has every result over every period, nothing merged being no share", () => {
    const series = toPrReviewResultsSeries(
      [
        {
          result: "noApproval",
          overall: { count: 1, total: 4 },
          points: [{ start: "2026-12-07", count: 1, total: 4 }],
        },
      ],
      {
        granularity: "week",
        from: new Date("2026-12-01T00:00:00Z"),
        to: new Date("2026-12-10T00:00:00Z"),
      },
    );

    expect(series.map(({ result }) => result)).toEqual([
      "sentBack",
      "noApproval",
      "noReview",
    ]);
    expect(series[1]).toEqual({
      result: "noApproval",
      overall: { count: 1, total: 4 },
      points: [
        { start: "2026-11-30", share: undefined },
        { start: "2026-12-07", share: { count: 1, total: 4 } },
      ],
    });
  });
});

describe("formatPrShare", () => {
  it.each([
    [0, 93, "0%"],
    [26, 93, "28%"],
    [1, 400, "<1%"],
    [399, 400, ">99%"],
    [5, 5, "100%"],
  ])("writes %d of %d as %s", (count, total, text) => {
    expect(formatPrShare({ count, total })).toBe(text);
  });
});

describe("formatTimesSentBack", () => {
  it("leaves out what is none", () => {
    expect(formatTimesSentBack({ once: 20, twice: 5, more: 1 })).toBe(
      "20 once, 5 twice, 1 more often",
    );
    expect(formatTimesSentBack({ once: 0, twice: 2, more: 0 })).toBe("2 twice");
    expect(formatTimesSentBack({ once: 0, twice: 0, more: 0 })).toBe("");
  });
});

describe("formatPrReviewResultLabel", () => {
  it("says what the share counts, out of how many", () => {
    expect(
      formatPrReviewResultLabel("noApproval", { count: 7, total: 93 }),
    ).toBe("merged without an approval, 7 of 93 pull requests");
  });
});
