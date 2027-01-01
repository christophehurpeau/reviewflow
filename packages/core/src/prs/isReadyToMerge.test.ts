import { describe, expect, it } from "vitest";
import type { ReviewersGroupedByState } from "../models/ReviewersGroupedByState.ts";
import { isReadyToMerge } from "./isReadyToMerge.ts";

type Pr = Parameters<typeof isReadyToMerge>[0]["pr"];

const reviewer = { id: 42, login: "reviewer", type: "User" };

const approvedWith = (
  reviews: Partial<ReviewersGroupedByState> = {},
): Pick<Pr, "reviews"> => ({
  reviews: {
    teamReviewRequested: [],
    reviewRequested: [],
    approved: [reviewer],
    changesRequested: [],
    dismissed: [],
    commented: [],
    ...reviews,
  },
});

const check = (overrides: Partial<Pr> = {}): boolean =>
  isReadyToMerge({
    pr: { isClosed: false, isDraft: false, ...approvedWith(), ...overrides },
    isAutomergeLabel: ({ name }) => name === "automerge",
  });

describe("isReadyToMerge", () => {
  it("is ready once approved with nothing else awaited", () => {
    expect(check()).toBe(true);
    expect(check({ labels: [{ id: 8, name: "feature" }] })).toBe(true);
  });

  it.each<[string, Partial<Pr>]>([
    ["closed", { isClosed: true }],
    ["a draft", { isDraft: true }],
    ["labeled automerge", { labels: [{ id: 7, name: "automerge" }] }],
    [
      "requested to auto-merge",
      { autoMergeRequestedBy: { id: 1, login: "author" } },
    ],
    ["without an approval that counts", approvedWith({ approved: [] })],
    [
      "waiting for a reviewer",
      approvedWith({ reviewRequested: [{ ...reviewer, id: 43 }] }),
    ],
    [
      "waiting for a team",
      approvedWith({ teamReviewRequested: [{ id: 1, name: "team" }] }),
    ],
    [
      "requested changes on",
      approvedWith({ changesRequested: [{ ...reviewer, id: 43 }] }),
    ],
    [
      "stored without its team requests",
      approvedWith({ teamReviewRequested: undefined }),
    ],
    ["stored without reviews", { reviews: undefined }],
  ])("is not ready when %s", (_, overrides) => {
    expect(check(overrides)).toBe(false);
  });
});
