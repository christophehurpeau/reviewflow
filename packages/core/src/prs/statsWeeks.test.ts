import { describe, expect, it } from "vitest";
import {
  closedAtUnset,
  toClosedAtSet,
  toFlowDatesSet,
  toStatsWeeks,
} from "./statsWeeks.ts";

describe("toStatsWeeks", () => {
  const createdAt = new Date("2026-12-02T09:00:00Z");

  it("has no ended key while there is no closing date", () => {
    const statsWeeks = toStatsWeeks({ createdAt, closedAt: undefined });

    expect(statsWeeks).toEqual({
      statsOpenedWeek: new Date("2026-11-30T00:00:00Z"),
    });
    expect(Object.keys(statsWeeks)).toEqual(["statsOpenedWeek"]);
  });

  it("gives the week of each date", () => {
    expect(
      toStatsWeeks({ createdAt, closedAt: new Date("2026-12-09T18:00:00Z") }),
    ).toEqual({
      statsOpenedWeek: new Date("2026-11-30T00:00:00Z"),
      statsEndedWeek: new Date("2026-12-07T00:00:00Z"),
    });
  });
});

describe("flow date writes", () => {
  it("sets the whole flow dates with their weeks", () => {
    const flowDates = {
      createdAt: new Date("2026-12-02T09:00:00Z"),
      openedAt: new Date("2026-12-02T09:00:00Z"),
      closedAt: new Date("2026-12-09T18:00:00Z"),
    };

    expect(toFlowDatesSet(flowDates)).toEqual({
      flowDates,
      statsOpenedWeek: new Date("2026-11-30T00:00:00Z"),
      statsEndedWeek: new Date("2026-12-07T00:00:00Z"),
    });
  });

  it("sets a closing date with its week", () => {
    expect(toClosedAtSet(new Date("2026-12-09T18:00:00Z"))).toEqual({
      "flowDates.closedAt": new Date("2026-12-09T18:00:00Z"),
      statsEndedWeek: new Date("2026-12-07T00:00:00Z"),
    });
  });

  it("unsets a closing date with its week", () => {
    expect(Object.keys(closedAtUnset)).toEqual([
      "flowDates.closedAt",
      "statsEndedWeek",
    ]);
  });
});
