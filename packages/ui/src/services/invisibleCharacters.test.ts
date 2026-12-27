import { describe, expect, it } from "vitest";
import {
  invisibleCharactersOf,
  revealInvisible,
} from "./invisibleCharacters.ts";

describe("revealInvisible", () => {
  it("spells out what reorders or hides text", () => {
    expect(revealInvisible("a\u202E b\u200Bc \u2066d\u2069")).toBe(
      "a[U+202E] b[U+200B]c [U+2066]d[U+2069]",
    );
    expect(revealInvisible("is\u200DAdmin")).toBe("is[U+200D]Admin");
  });

  it("leaves ordinary text, emojis, joined words and a byte order mark", () => {
    for (const line of [
      "const a = 1; // déjà vu",
      "👨\u200D👩\u200D👧 ❤️",
      "می\u200Cخواهم",
      "\uFEFFimport a",
    ]) {
      expect(revealInvisible(line)).toBe(line);
    }
  });
});

describe("invisibleCharactersOf", () => {
  it("names each character once", () => {
    expect(invisibleCharactersOf(["a\u202E", "b\u202E\u200B", "c"])).toEqual([
      "U+202E",
      "U+200B",
    ]);
  });
});
