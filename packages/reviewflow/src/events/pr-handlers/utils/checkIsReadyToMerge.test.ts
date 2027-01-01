import { describe, expect, it } from "vitest";
import { checkIsReadyToMerge } from "./checkIsReadyToMerge.ts";
import { createEmptyReviews } from "./groupReviewsWithState.ts";

type Options = Parameters<typeof checkIsReadyToMerge>[0];

const reviewer = { id: 42, login: "reviewer", type: "User" };
const automergeLabel = { id: 7, name: "automerge" };

const check = ({
  pullRequest,
  reviewflowPr,
}: {
  pullRequest?: Partial<Options["pullRequest"]>;
  reviewflowPr?: Partial<Options["reviewflowPr"]>;
} = {}): boolean =>
  checkIsReadyToMerge({
    pullRequest: {
      state: "open",
      draft: false,
      auto_merge: null,
      ...pullRequest,
    },
    reviewflowPr: {
      reviews: { ...createEmptyReviews(), approved: [reviewer] },
      ...reviewflowPr,
    },
    automergeLabel,
  });

const approvedWith = (
  reviews: Partial<Options["reviewflowPr"]["reviews"]>,
): Parameters<typeof check>[0] => ({
  reviewflowPr: {
    reviews: { ...createEmptyReviews(), approved: [reviewer], ...reviews },
  },
});

describe("checkIsReadyToMerge", () => {
  it("is ready once approved with nothing else awaited", () => {
    expect(check()).toBe(true);
    expect(
      check({ reviewflowPr: { labels: [{ id: 8, name: "feature" }] } }),
    ).toBe(true);
  });

  it.each<[string, Parameters<typeof check>[0]]>([
    ["closed", { pullRequest: { state: "closed" } }],
    ["a draft", { pullRequest: { draft: true } }],
    [
      "set to auto-merge on GitHub",
      {
        pullRequest: { auto_merge: {} },
      },
    ],
    ["labeled automerge", { reviewflowPr: { labels: [automergeLabel] } }],
    [
      "requested to auto-merge",
      { reviewflowPr: { autoMergeRequestedBy: { id: 1, login: "author" } } },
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
  ])("is not ready when %s", (_, options) => {
    expect(check(options)).toBe(false);
  });
});
