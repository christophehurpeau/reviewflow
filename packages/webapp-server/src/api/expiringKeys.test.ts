import { describe, expect, it } from "vitest";
import { createExpiringKeys } from "./expiringKeys.ts";

describe("createExpiringKeys", () => {
  it("forgets a key once its time is over, or when asked to", () => {
    let now = 0;
    const keys = createExpiringKeys(100, () => now);
    keys.add("a");
    keys.add("b");
    keys.delete("b");
    now = 99;

    expect(keys.has("a")).toBe(true);
    expect(keys.has("b")).toBe(false);

    now = 100;
    expect(keys.has("a")).toBe(false);
  });
});
