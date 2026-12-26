import { describe, expect, it } from "vitest";
import {
  formatPrStatsDay,
  formatPrStatsPeriod,
  getPrDelayAxisTicks,
  getPrStatsAxisLabels,
  getPrStatsAxisTicks,
} from "./prStatsChart.ts";

describe("getPrStatsAxisTicks", () => {
  it("draws one line per pull request up to four", () => {
    expect(getPrStatsAxisTicks(1)).toEqual([0, 1]);
    expect(getPrStatsAxisTicks(3)).toEqual([0, 1, 2, 3]);
    expect(getPrStatsAxisTicks(4)).toEqual([0, 1, 2, 3, 4]);
  });

  it("widens the step to keep four intervals at most", () => {
    expect(getPrStatsAxisTicks(5)).toEqual([0, 2, 4, 6]);
    expect(getPrStatsAxisTicks(11)).toEqual([0, 5, 10, 15]);
    expect(getPrStatsAxisTicks(20)).toEqual([0, 5, 10, 15, 20]);
    expect(getPrStatsAxisTicks(128)).toEqual([0, 50, 100, 150]);
    expect(getPrStatsAxisTicks(2400)).toEqual([0, 1000, 2000, 3000]);
  });

  it("stops at the first line reaching the highest count", () => {
    expect(getPrStatsAxisTicks(100).at(-1)).toBe(100);
    expect(getPrStatsAxisTicks(101).at(-1)).toBe(150);
  });

  it("still has an axis when nothing is counted", () => {
    expect(getPrStatsAxisTicks(0)).toEqual([0, 1]);
    expect(getPrStatsAxisTicks(Number.NaN)).toEqual([0, 1]);
  });
});

describe("getPrDelayAxisTicks", () => {
  const minuteMs = 60 * 1000;
  const hourMs = 60 * minuteMs;
  const dayMs = 24 * hourMs;
  const labelsOf = (maxMs: number): string[] =>
    getPrDelayAxisTicks(maxMs).map(({ label }) => label);

  it.each([
    [40 * 1000, ["0", "1m"]],
    [35 * minuteMs, ["0", "10m", "20m", "30m", "40m"]],
    [2 * hourMs, ["0", "30m", "60m", "90m", "120m"]],
    [7 * hourMs, ["0", "2h", "4h", "6h", "8h"]],
    [47 * hourMs, ["0", "12h", "24h", "36h", "48h"]],
    [3 * dayMs, ["0", "1d", "2d", "3d"]],
    [31 * dayMs, ["0", "10d", "20d", "30d", "40d"]],
  ])("names the ticks up to %d ms in one unit", (maxMs, labels) => {
    expect(labelsOf(maxMs)).toEqual(labels);
  });

  it("gives each tick its duration, the last one reaching the longest", () => {
    expect(getPrDelayAxisTicks(5 * hourMs)).toEqual([
      { valueMs: 0, label: "0" },
      { valueMs: 2 * hourMs, label: "2h" },
      { valueMs: 4 * hourMs, label: "4h" },
      { valueMs: 6 * hourMs, label: "6h" },
    ]);
  });

  it("still has an axis when every delay is 0", () => {
    expect(labelsOf(0)).toEqual(["0", "1m"]);
  });
});

const starts = (length: number): string[] =>
  Array.from({ length }, (_, index) => `period-${index}`);

describe("getPrStatsAxisLabels", () => {
  it("names every period when they are few", () => {
    expect(getPrStatsAxisLabels(starts(3), 5)).toEqual([
      { start: "period-0", span: 1 },
      { start: "period-1", span: 1 },
      { start: "period-2", span: 1 },
    ]);
  });

  it("names periods evenly apart, each label standing under its span", () => {
    expect(getPrStatsAxisLabels(starts(53), 5)).toEqual([
      { start: "period-0", span: 11 },
      { start: "period-11", span: 11 },
      { start: "period-22", span: 11 },
      { start: "period-33", span: 11 },
      { start: "period-44", span: 9 },
    ]);
  });

  it("leaves out a last label that has less than three quarters of the room", () => {
    expect(getPrStatsAxisLabels(starts(13), 5)).toEqual([
      { start: "period-0", span: 3 },
      { start: "period-3", span: 3 },
      { start: "period-6", span: 3 },
      { start: "period-9", span: 4 },
    ]);
    expect(getPrStatsAxisLabels(starts(14), 5)).toEqual([
      { start: "period-0", span: 3 },
      { start: "period-3", span: 3 },
      { start: "period-6", span: 3 },
      { start: "period-9", span: 5 },
    ]);
  });

  it("spans every period, whatever their number", () => {
    for (let length = 0; length <= 120; length++) {
      const labels = getPrStatsAxisLabels(starts(length), 5);
      expect(labels.length).toBeLessThanOrEqual(5);
      expect(labels.reduce((total, { span }) => total + span, 0)).toBe(length);
    }
  });

  it("has no label without a period", () => {
    expect(getPrStatsAxisLabels([], 5)).toEqual([]);
  });
});

describe("formatPrStatsDay", () => {
  it("names the day in UTC, without its year", () => {
    expect(formatPrStatsDay("2026-12-07")).toBe("Dec 7");
    expect(formatPrStatsDay("2026-01-01")).toBe("Jan 1");
  });

  it("hands back what is not a day", () => {
    expect(formatPrStatsDay("2026-02-30")).toBe("2026-02-30");
  });
});

describe("formatPrStatsPeriod", () => {
  it("names a day with its year", () => {
    expect(formatPrStatsPeriod("2026-12-07", "day")).toBe("Dec 7, 2026");
  });

  it("names a week by its Monday", () => {
    expect(formatPrStatsPeriod("2026-12-07", "week")).toBe(
      "week of Dec 7, 2026",
    );
  });
});
