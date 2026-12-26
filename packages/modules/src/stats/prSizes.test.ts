import { describe, expect, it } from "vitest";
import { toPrSize } from "./prSizes.ts";

describe("toPrSize", () => {
  it.each([
    [0, "small"],
    [100, "small"],
    [101, "medium"],
    [500, "medium"],
    [501, "large"],
  ])("of %d lines is %s", (changedLines, size) => {
    expect(toPrSize(changedLines)).toBe(size);
  });
});
