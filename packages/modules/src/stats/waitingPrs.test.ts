import { describe, expect, it } from "vitest";
import { getPrWaitMs } from "./waitingPrs.ts";

describe("getPrWaitMs", () => {
  const readyAt = new Date("2026-12-04T10:00:00Z");
  const dayMs = 24 * 60 * 60 * 1000;

  it("leaves out the days off", () => {
    expect(
      getPrWaitMs(
        { readyAt, daysOffMs: 2 * dayMs },
        new Date("2026-12-08T10:00:00Z"),
      ),
    ).toBe(2 * dayMs);
  });

  it("is never negative, whatever the clock of the device says", () => {
    expect(
      getPrWaitMs({ readyAt, daysOffMs: 0 }, new Date("2026-12-04T09:59:00Z")),
    ).toBe(0);
  });
});
