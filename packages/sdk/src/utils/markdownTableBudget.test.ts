import { describe, expect, it } from "vitest";
import { exceedsTableBudget } from "./markdownTableBudget.ts";

const table = (columns: number, rows: number, prefix = ""): string =>
  [
    prefix + "|a".repeat(columns),
    prefix + "|-".repeat(columns),
    ...Array.from({ length: rows }, () => `${prefix}x`),
  ].join("\n");

describe("exceedsTableBudget", () => {
  it("accepts ordinary tables and long prose", () => {
    expect(exceedsTableBudget(table(10, 500))).toBe(false);
    expect(exceedsTableBudget("a | b\n".repeat(10_000))).toBe(false);
  });

  it.each(["", "> ", "  "])("refuses a wide table of short lines", (prefix) => {
    expect(exceedsTableBudget(table(1000, 1000, prefix))).toBe(true);
  });

  it("adds up the tables of a text", () => {
    const tables = Array.from({ length: 30 }, () => table(100, 10)).join(
      "\n\n",
    );
    expect(exceedsTableBudget(tables)).toBe(true);
  });
});
