import { describe, expect, it } from "vitest";
import { verdictRefusal } from "./pullRequestReview.ts";

describe("verdictRefusal", () => {
  it("refuses a verdict on a closed or merged pull request", () => {
    expect(verdictRefusal("merged")).toMatch(/is merged/);
    expect(verdictRefusal("closed")).toMatch(/is closed/);
    expect(verdictRefusal("open")).toBeNull();
    expect(verdictRefusal("draft")).toBeNull();
  });
});
