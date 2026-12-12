import { describe, expect, it } from "vitest";
import { webappErrorMessage } from "./webappErrors.ts";

describe("webappErrorMessage", () => {
  it("writes the message of a known code", () => {
    expect(webappErrorMessage("not-org-member")).toBe(
      "You are not a member of this organization.",
    );
  });

  it("shows nothing for a text it did not write, or no code at all", () => {
    for (const code of [
      "Your account is locked, call +1 555 0100",
      "toString",
      "__proto__",
      "",
      undefined,
      ["not-org-member"],
    ]) {
      expect(webappErrorMessage(code)).toBeUndefined();
    }
  });
});
