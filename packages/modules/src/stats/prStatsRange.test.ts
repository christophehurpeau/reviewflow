import { describe, expect, it } from "vitest";
import { clampPrStatsFrom, getEarliestPrStatsFrom } from "./prStatsRange.ts";

const now = new Date("2026-12-10T15:42:00.000Z");

describe("getEarliestPrStatsFrom", () => {
  it("goes 12 months back per week", () => {
    expect(getEarliestPrStatsFrom("week", now)).toEqual(
      new Date("2025-12-10T00:00:00.000Z"),
    );
  });

  it("goes 90 days back per day", () => {
    expect(getEarliestPrStatsFrom("day", now)).toEqual(
      new Date("2026-09-11T00:00:00.000Z"),
    );
  });
});

describe("clampPrStatsFrom", () => {
  it("keeps a day within the range", () => {
    expect(
      clampPrStatsFrom({
        from: new Date("2026-06-01T00:00:00.000Z"),
        granularity: "week",
        now,
      }),
    ).toEqual(new Date("2026-06-01T00:00:00.000Z"));
  });

  it("drops the time of the day asked", () => {
    expect(
      clampPrStatsFrom({
        from: new Date("2026-12-01T18:30:00.000Z"),
        granularity: "day",
        now,
      }),
    ).toEqual(new Date("2026-12-01T00:00:00.000Z"));
  });

  it("stops a series per week 12 months back", () => {
    expect(
      clampPrStatsFrom({
        from: new Date("2020-01-01T00:00:00.000Z"),
        granularity: "week",
        now,
      }),
    ).toEqual(new Date("2025-12-10T00:00:00.000Z"));
  });

  it("stops a series per day 90 days back, where per week would go on", () => {
    expect(
      clampPrStatsFrom({
        from: new Date("2026-06-01T00:00:00.000Z"),
        granularity: "day",
        now,
      }),
    ).toEqual(new Date("2026-09-11T00:00:00.000Z"));
  });
});
