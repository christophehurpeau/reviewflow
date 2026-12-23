import { describe, expect, it } from "vitest";
import { skipCiCommitMessage } from "./skipCiCommitMessage.ts";

describe("skipCiCommitMessage", () => {
  it("adds [skip ci] between the title and the number, and keeps the body", () => {
    expect(
      skipCiCommitMessage(
        { title: "feat: ship it (#412)", body: "Closes #3" },
        412,
      ),
    ).toEqual({ title: "feat: ship it [skip ci] (#412)", body: "Closes #3" });
  });

  it("leaves a message that has it already", () => {
    const message = { title: "feat: ship it [skip ci] (#412)", body: "" };
    expect(skipCiCommitMessage(message, 412)).toEqual(message);
  });
});
