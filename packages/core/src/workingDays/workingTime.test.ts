import { describe, expect, it } from "vitest";
import { createWorkingTimeMeasure, measureElapsedTime } from "./workingTime.ts";
import { toZonedDayStart } from "./zonedDay.ts";

const hourMs = 60 * 60 * 1000;

const hoursBetween = (
  publicHolidays: string | undefined,
  start: string,
  end: string,
): number => {
  const from = new Date(start);
  const to = new Date(end);
  return (
    createWorkingTimeMeasure({ publicHolidays, from, to })(from, to) / hourMs
  );
};

describe("toZonedDayStart", () => {
  it.each([
    ["UTC", "2026-07-14", "2026-07-14T00:00:00.000Z"],
    ["Europe/Paris", "2026-07-14", "2026-07-13T22:00:00.000Z"],
    ["Europe/Paris", "2026-12-25", "2026-12-24T23:00:00.000Z"],
    ["America/Los_Angeles", "2026-12-25", "2026-12-25T08:00:00.000Z"],
    ["Asia/Kolkata", "2026-12-25", "2026-12-24T18:30:00.000Z"],
    // the clocks change during these days, and the day after
    ["Europe/Paris", "2026-03-29", "2026-03-28T23:00:00.000Z"],
    ["Europe/Paris", "2026-03-30", "2026-03-29T22:00:00.000Z"],
    ["Europe/Paris", "2026-10-25", "2026-10-24T22:00:00.000Z"],
    ["Europe/Paris", "2026-10-26", "2026-10-25T23:00:00.000Z"],
  ])("in %s, %s starts at %s", (timeZone, day, expected) => {
    expect(
      toZonedDayStart(new Date(`${day}T00:00:00.000Z`), timeZone).toISOString(),
    ).toBe(expected);
  });
});

describe("createWorkingTimeMeasure", () => {
  it("leaves out the weekend, not the nights", () => {
    // Friday 17:00 to Monday 10:00
    expect(
      hoursBetween(undefined, "2026-12-04T17:00:00Z", "2026-12-07T10:00:00Z"),
    ).toBe(17);
    // Tuesday to Wednesday
    expect(
      hoursBetween(undefined, "2026-12-08T17:00:00Z", "2026-12-09T10:00:00Z"),
    ).toBe(17);
  });

  it("counts nothing of what starts and ends on days off", () => {
    expect(
      hoursBetween(undefined, "2026-12-05T09:00:00Z", "2026-12-06T18:00:00Z"),
    ).toBe(0);
  });

  it("counts from Monday what starts on a weekend", () => {
    expect(
      hoursBetween(undefined, "2026-12-05T09:00:00Z", "2026-12-07T09:00:00Z"),
    ).toBe(9);
  });

  it("knows no public holiday without a country", () => {
    // May 1st 2026 is a Friday
    expect(
      hoursBetween(undefined, "2026-04-30T12:00:00Z", "2026-05-01T12:00:00Z"),
    ).toBe(24);
  });

  it("leaves out the public holidays of the country, in its time zone", () => {
    // Thursday 12:00 to Monday 12:00 in Paris, over May 1st and the weekend
    expect(
      hoursBetween("FR", "2026-04-30T10:00:00Z", "2026-05-04T10:00:00Z"),
    ).toBe(24);
  });

  it("leaves out once a holiday on a weekend", () => {
    // Assumption is on Saturday, August 15th 2026
    expect(
      hoursBetween("FR", "2026-08-14T10:00:00Z", "2026-08-17T10:00:00Z"),
    ).toBe(24);
  });

  it("leaves out the holidays of a region in that region only", () => {
    // Good Friday, April 3rd 2026
    const goodFriday = [
      "2026-04-02T10:00:00Z",
      "2026-04-03T10:00:00Z",
    ] as const;
    expect(hoursBetween("FR", ...goodFriday)).toBe(24);
    expect(hoursBetween("FR-57", ...goodFriday)).toBe(12);
  });

  it("follows the weekend of the country", () => {
    // Friday and Saturday in Israel: Thursday to Sunday noon
    expect(
      hoursBetween("IL", "2026-11-05T10:00:00Z", "2026-11-08T10:00:00Z"),
    ).toBe(24);
  });

  it("crosses the end of a year, and a weekend the clocks change in", () => {
    // Christmas on Friday, the weekend, then January 1st on Friday
    expect(
      hoursBetween("FR", "2026-12-24T11:00:00Z", "2027-01-04T11:00:00Z"),
    ).toBe(5 * 24);
    // 23 hours of the Sunday the clocks go forward
    expect(
      hoursBetween("FR", "2026-03-27T11:00:00Z", "2026-03-30T10:00:00Z"),
    ).toBe(24);
  });

  it("measures parts adding up to the whole", () => {
    const from = new Date("2026-04-28T15:12:00Z");
    const middle = new Date("2026-05-09T03:00:00Z");
    const to = new Date("2026-06-02T08:40:00Z");
    const measure = createWorkingTimeMeasure({
      publicHolidays: "FR",
      from,
      to,
    });
    expect(measure(from, middle) + measure(middle, to)).toBe(measure(from, to));
  });
});

it("measures every day without the option", () => {
  expect(
    measureElapsedTime(
      new Date("2026-12-04T17:00:00Z"),
      new Date("2026-12-07T10:00:00Z"),
    ) / hourMs,
  ).toBe(65);
});
