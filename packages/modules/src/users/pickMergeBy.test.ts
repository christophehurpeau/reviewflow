import { describe, expect, it } from "vitest";
import { pickMergeBy } from "./pickMergeBy.ts";

describe("pickMergeBy", () => {
  it("prefers the member's choice in the org", () => {
    expect(
      pickMergeBy({
        orgMember: "self",
        user: "reviewflow",
        orgDefault: "reviewflow",
      }),
    ).toEqual({ mergeBy: "self", source: "org-member" });
  });

  it("falls back to the user's own choice", () => {
    expect(
      pickMergeBy({
        orgMember: undefined,
        user: "self",
        orgDefault: "reviewflow",
      }),
    ).toEqual({ mergeBy: "self", source: "user" });
  });

  it("falls back to the org default", () => {
    expect(
      pickMergeBy({
        orgMember: undefined,
        user: undefined,
        orgDefault: "self",
      }),
    ).toEqual({ mergeBy: "self", source: "org-default" });
  });

  it("applies nothing when nothing is chosen", () => {
    expect(
      pickMergeBy({
        orgMember: undefined,
        user: undefined,
        orgDefault: undefined,
      }),
    ).toBeUndefined();
  });
});
