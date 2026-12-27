import { describe, expect, it } from "vitest";
import type { PrStatsPoint } from "./StatsService.ts";
import type { ToPrStatsSeriesOptions } from "./toPrStatsSeries.ts";
import { prOutcomes, toPrStatsSeries } from "./toPrStatsSeries.ts";

const createPoint = (
  start: string,
  overrides: Partial<PrStatsPoint> = {},
): PrStatsPoint => ({
  start,
  merged: 0,
  mergedByAccount: {},
  closed: 0,
  opened: { merged: 0, closed: 0, open: 0 },
  ...overrides,
});

const perWeek: ToPrStatsSeriesOptions = {
  view: "merged",
  outcomes: prOutcomes,
  granularity: "week",
  from: new Date("2026-11-25T00:00:00.000Z"),
  to: new Date("2026-12-10T15:00:00.000Z"),
};

describe("toPrStatsSeries", () => {
  it("has every week from the one holding `from` to the one holding `to`", () => {
    const series = toPrStatsSeries([], perWeek);

    expect(series.map(({ start }) => start)).toEqual([
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
    ]);
  });

  it("has every day, both ends included", () => {
    const series = toPrStatsSeries([], {
      ...perWeek,
      granularity: "day",
      from: new Date("2026-11-29T00:00:00.000Z"),
      to: new Date("2026-12-02T23:59:59.000Z"),
    });

    expect(series.map(({ start }) => start)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
    ]);
  });

  it("puts a period nothing happened in at zero", () => {
    const series = toPrStatsSeries(
      [
        createPoint("2026-12-07", {
          merged: 4,
          mergedByAccount: { 1: 3, 2: 1 },
        }),
      ],
      perWeek,
    );

    expect(series).toEqual([
      {
        start: "2026-11-23",
        total: 0,
        outcomes: { merged: 0, closed: 0, open: 0 },
        accounts: {},
      },
      {
        start: "2026-11-30",
        total: 0,
        outcomes: { merged: 0, closed: 0, open: 0 },
        accounts: {},
      },
      {
        start: "2026-12-07",
        total: 4,
        outcomes: { merged: 4, closed: 0, open: 0 },
        accounts: { 1: 3, 2: 1 },
      },
    ]);
  });

  it("counts by merge date in the merged view, not what was opened then", () => {
    const [point] = toPrStatsSeries(
      [
        createPoint("2026-12-07", {
          merged: 2,
          closed: 5,
          opened: { merged: 7, closed: 1, open: 3 },
        }),
      ],
      { ...perWeek, from: new Date("2026-12-07T00:00:00.000Z") },
    );

    expect(point).toEqual({
      start: "2026-12-07",
      total: 2,
      outcomes: { merged: 2, closed: 0, open: 0 },
      accounts: {},
    });
  });

  it("carries the count of each outcome in the opened view", () => {
    const [point] = toPrStatsSeries(
      [
        createPoint("2026-12-07", {
          merged: 2,
          mergedByAccount: { 1: 2 },
          opened: { merged: 7, closed: 1, open: 3 },
        }),
      ],
      {
        ...perWeek,
        view: "opened",
        from: new Date("2026-12-07T00:00:00.000Z"),
      },
    );

    expect(point).toEqual({
      start: "2026-12-07",
      total: 11,
      outcomes: { merged: 7, closed: 1, open: 3 },
      accounts: {},
    });
  });

  it("leaves a hidden outcome out of the total", () => {
    const [point] = toPrStatsSeries(
      [
        createPoint("2026-12-07", {
          opened: { merged: 7, closed: 1, open: 3 },
        }),
      ],
      {
        ...perWeek,
        view: "opened",
        outcomes: ["open", "closed"],
        from: new Date("2026-12-07T00:00:00.000Z"),
      },
    );

    expect(point).toEqual({
      start: "2026-12-07",
      total: 4,
      outcomes: { merged: 0, closed: 1, open: 3 },
      accounts: {},
    });
  });

  it("drops a point outside the range", () => {
    const series = toPrStatsSeries(
      [createPoint("2026-11-16", { merged: 9 })],
      perWeek,
    );

    expect(series.every(({ total }) => total === 0)).toBe(true);
  });

  it("is empty when the range ends before it starts", () => {
    expect(
      toPrStatsSeries([], {
        ...perWeek,
        to: new Date("2026-11-01T00:00:00.000Z"),
      }),
    ).toEqual([]);
  });
});
