import { describe, expect, it } from "vitest";
import { parseSuggestions } from "@reviewflow/sdk";
import { suggestionBlock } from "./pull-request-diff-lines.ts";

describe("suggestionBlock", () => {
  it("wraps the lines in a suggestion fence", () => {
    expect(suggestionBlock(["a", "b"])).toBe("```suggestion\na\nb\n```");
  });

  it("holds lines that are fences themselves", () => {
    const lines = ["```", "@someone", "````ts"];
    expect(parseSuggestions(suggestionBlock(lines)).committable).toEqual([
      lines,
    ]);
  });
});
