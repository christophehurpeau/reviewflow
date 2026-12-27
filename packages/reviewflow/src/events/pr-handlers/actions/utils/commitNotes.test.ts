import { describe, expect, it } from "vitest";
import { formatCommitNote, readCommitNote } from "./commitNotes.ts";

describe("commit notes", () => {
  it.each([
    ["drop node 20", "- ` drop node 20 ` (abc123)"],
    ["thanks @someone", "- ` thanks @someone ` (abc123)"],
    ["use `a` and ``b``", "- ``` use `a` and ``b`` ``` (abc123)"],
    ["`quoted`", "- `` `quoted` `` (abc123)"],
    [
      "![](https://example.com/a.png)",
      "- ` ![](https://example.com/a.png) ` (abc123)",
    ],
  ])("writes %s as code, and reads it back", (text, line) => {
    expect(formatCommitNote(text, "abc123")).toBe(line);
    expect(readCommitNote(line)).toBe(text);
  });

  it("writes a note on one line", () => {
    expect(formatCommitNote(" first\n\n# second ", "abc123")).toBe(
      "- ` first # second ` (abc123)",
    );
  });

  it("reads a note written without code", () => {
    expect(readCommitNote("- drop node 20 (abc123)")).toBe("drop node 20");
  });

  it("leaves another line as it is", () => {
    expect(readCommitNote("Breaking Changes:")).toBe("Breaking Changes:");
  });
});
