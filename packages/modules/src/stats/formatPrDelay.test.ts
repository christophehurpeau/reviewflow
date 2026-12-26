import { describe, expect, it } from "vitest";
import { formatPrDelay } from "./formatPrDelay.ts";

const secondMs = 1000;
const minuteMs = 60 * secondMs;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;

describe("formatPrDelay", () => {
  it.each([
    [0, "<1m"],
    [29 * secondMs, "<1m"],
    [45 * minuteMs, "45m"],
    [hourMs, "1h"],
    [3 * hourMs + 20 * minuteMs, "3h 20m"],
    [dayMs, "1d"],
    [2 * dayMs + 4 * hourMs, "2d 4h"],
    [40 * dayMs, "40d"],
  ])("writes %d ms as %s", (delayMs, text) => {
    expect(formatPrDelay(delayMs)).toBe(text);
  });

  it("carries what it rounds up to the next unit", () => {
    expect(formatPrDelay(59 * minuteMs + 40 * secondMs)).toBe("1h");
    expect(formatPrDelay(dayMs - 10 * secondMs)).toBe("1d");
    expect(formatPrDelay(2 * dayMs - 10 * minuteMs)).toBe("2d");
  });
});
