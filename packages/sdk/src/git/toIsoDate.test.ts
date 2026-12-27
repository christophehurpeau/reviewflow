import { describe, expect, it } from "vitest";
import { toIsoDate } from "./toIsoDate.ts";

describe("toIsoDate", () => {
  it("reads a date git prints, in UTC", () => {
    expect(toIsoDate("2026-01-01T02:00:00+02:00")).toBe(
      "2026-01-01T00:00:00.000Z",
    );
  });

  it("falls back on a year no date can hold", () => {
    expect(toIsoDate("12026-01-01T00:00:00+00:00")).toBe(
      "1970-01-01T00:00:00.000Z",
    );
  });
});
