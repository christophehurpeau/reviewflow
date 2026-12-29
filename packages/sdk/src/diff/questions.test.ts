import { describe, expect, it } from "vitest";
import type { PullRequestQuestionAnchor } from "./questions.ts";
import { isQuestionOnRange, questionLocation } from "./questions.ts";

const anchor: PullRequestQuestionAnchor = {
  path: "src/app.ts",
  side: "RIGHT",
  line: 12,
  startLine: null,
  startSide: null,
  excerpt: null,
};
const range: PullRequestQuestionAnchor = {
  ...anchor,
  startLine: 10,
  startSide: "RIGHT",
};

describe("questionLocation", () => {
  it("names one line, or a range on one side", () => {
    expect(questionLocation(anchor)).toBe("src/app.ts:12");
    expect(questionLocation(range)).toBe("src/app.ts:10-12");
  });

  it("names the last line of a range across the two sides", () => {
    expect(questionLocation({ ...range, startSide: "LEFT" })).toBe(
      "src/app.ts:12",
    );
  });
});

describe("isQuestionOnRange", () => {
  const asked = { head: "h1", base: "b1", text: "Why?" };

  it("places the new side's lines on the same head, whatever the base", () => {
    const question = { ...asked, anchor };
    expect(isQuestionOnRange(question, { head: "h1", base: "b2" })).toBe(true);
    expect(isQuestionOnRange(question, { head: "h2", base: "b1" })).toBe(false);
  });

  it("places the old side's lines on the same base only", () => {
    const left = { ...asked, anchor: { ...anchor, side: "LEFT" as const } };
    const across = {
      ...asked,
      anchor: { ...range, startSide: "LEFT" as const },
    };
    for (const question of [left, across]) {
      expect(isQuestionOnRange(question, { head: "h1", base: "b1" })).toBe(
        true,
      );
      expect(isQuestionOnRange(question, { head: "h1", base: "b2" })).toBe(
        false,
      );
    }
  });

  it("places no question on the pull request as a whole", () => {
    expect(
      isQuestionOnRange({ ...asked, anchor: null }, { head: "h1", base: "b1" }),
    ).toBe(false);
  });
});
