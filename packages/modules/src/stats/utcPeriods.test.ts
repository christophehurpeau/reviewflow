import { describe, expect, it } from "vitest";
import {
  parseUtcDay,
  toNextPrStatsPeriodStart,
  toPrStatsPeriodStart,
  toUtcDayString,
  toUtcWeekStart,
} from "./utcPeriods.ts";

describe("toUtcWeekStart", () => {
  it("gives the previous Monday for a Sunday", () => {
    expect(toUtcWeekStart(new Date("2026-12-06T23:59:59.999Z"))).toEqual(
      new Date("2026-11-30T00:00:00.000Z"),
    );
  });

  it("keeps a Monday at 00:00 UTC", () => {
    expect(toUtcWeekStart(new Date("2026-12-07T00:00:00.000Z"))).toEqual(
      new Date("2026-12-07T00:00:00.000Z"),
    );
  });

  it("drops the time of a day within the week", () => {
    expect(toUtcWeekStart(new Date("2026-12-10T15:42:07.123Z"))).toEqual(
      new Date("2026-12-07T00:00:00.000Z"),
    );
  });

  it("crosses a year boundary", () => {
    expect(toUtcWeekStart(new Date("2027-01-01T12:00:00.000Z"))).toEqual(
      new Date("2026-12-28T00:00:00.000Z"),
    );
  });

  it("reads the day in UTC, not in the offset the date was written with", () => {
    expect(toUtcWeekStart(new Date("2026-12-07T00:30:00+01:00"))).toEqual(
      new Date("2026-11-30T00:00:00.000Z"),
    );
  });
});

describe("parseUtcDay", () => {
  it("reads a day as its UTC midnight", () => {
    expect(parseUtcDay("2026-12-10")).toEqual(
      new Date("2026-12-10T00:00:00.000Z"),
    );
  });

  it.each([
    "2026-12-10T00:00:00Z",
    "2026-13-01",
    "2026-02-30",
    "10/12/2026",
    "",
  ])("refuses %j", (day) => {
    expect(parseUtcDay(day)).toBeUndefined();
  });
});

describe("toPrStatsPeriodStart", () => {
  const date = new Date("2026-12-10T15:42:07.123Z");

  it("is the Monday of the week", () => {
    expect(toUtcDayString(toPrStatsPeriodStart(date, "week"))).toBe(
      "2026-12-07",
    );
  });

  it("is the day itself", () => {
    expect(toPrStatsPeriodStart(date, "day")).toEqual(
      new Date("2026-12-10T00:00:00.000Z"),
    );
  });
});

describe("toNextPrStatsPeriodStart", () => {
  it("steps a week, across the end of summer time in Europe", () => {
    expect(
      toNextPrStatsPeriodStart(new Date("2026-10-19T00:00:00.000Z"), "week"),
    ).toEqual(new Date("2026-10-26T00:00:00.000Z"));
  });

  it("steps a day, across a month end", () => {
    expect(
      toNextPrStatsPeriodStart(new Date("2026-11-30T00:00:00.000Z"), "day"),
    ).toEqual(new Date("2026-12-01T00:00:00.000Z"));
  });
});
