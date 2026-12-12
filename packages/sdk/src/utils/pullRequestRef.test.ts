import { describe, expect, it } from "vitest";
import { pullRequestRefOf } from "./pullRequestRef.ts";

describe("pullRequestRefOf", () => {
  it("reads owner/repo and a positive number", () => {
    expect(pullRequestRefOf("owner/repo", 7)).toEqual({
      ownerRepo: "owner/repo",
      number: 7,
    });
  });

  it("says why anything else names no pull request", () => {
    for (const ownerRepo of [
      undefined,
      "repo",
      "owner/repo/x",
      "o wner/repo",
    ]) {
      expect(pullRequestRefOf(ownerRepo, 7)).toBe("repo must be owner/repo");
    }
    for (const number of [undefined, "7", 0, 1.5]) {
      expect(pullRequestRefOf("owner/repo", number)).toBe(
        "number must be a pull request number",
      );
    }
  });
});
