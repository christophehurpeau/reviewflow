import { describe, expect, it } from "vitest";
import type { PrCycleTimes } from "./StatsService.ts";
import {
  formatPrCycleStepLabel,
  toPrCycleTimesSeries,
} from "./prCycleTimes.ts";

const hourMs = 60 * 60 * 1000;
const threeWeeks = {
  granularity: "week",
  from: new Date("2026-11-25T00:00:00Z"),
  to: new Date("2026-12-10T15:00:00Z"),
} as const;

describe("toPrCycleTimesSeries", () => {
  it("has every period, one without a pull request having no delay", () => {
    const merge: PrCycleTimes = {
      step: "merge",
      overall: { medianMs: 3 * hourMs, count: 5 },
      points: [
        { start: "2026-11-23", medianMs: 2 * hourMs, count: 4 },
        { start: "2026-12-07", medianMs: 0, count: 1 },
      ],
      bySize: { small: { medianMs: hourMs, count: 5 } },
    };

    expect(toPrCycleTimesSeries([merge], threeWeeks)[2]).toEqual({
      step: "merge",
      overall: { medianMs: 3 * hourMs, count: 5 },
      points: [
        { start: "2026-11-23", delay: { medianMs: 2 * hourMs, count: 4 } },
        { start: "2026-11-30", delay: undefined },
        { start: "2026-12-07", delay: { medianMs: 0, count: 1 } },
      ],
      bySize: { small: { medianMs: hourMs, count: 5 } },
    });
  });

  it("has every step in the order they are reached, even when nothing was sent", () => {
    const series = toPrCycleTimesSeries([], threeWeeks);

    expect(series.map(({ step }) => step)).toEqual([
      "firstReview",
      "approval",
      "merge",
      "mergeAfterApproval",
    ]);
    expect(series.map(({ overall }) => overall)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(series.map(({ points }) => points.length)).toEqual([3, 3, 3, 3]);
  });
});

describe("formatPrCycleStepLabel", () => {
  it("names the step and how many pull requests it is the median of", () => {
    expect(formatPrCycleStepLabel("firstReview", 1200)).toBe(
      "from ready to first review, median of 1,200 merged pull requests",
    );
    expect(formatPrCycleStepLabel("merge", 1)).toBe(
      "from ready to merge, median of 1 merged pull request",
    );
    expect(formatPrCycleStepLabel("mergeAfterApproval", 2)).toBe(
      "from approval to merge, median of 2 merged pull requests",
    );
  });
});
