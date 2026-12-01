import { describe, expect, it } from "vitest";
import type { BlockedMergeReasonParams } from "./merge-blockers.ts";
import { blockedMergeReason } from "./merge-blockers.ts";

type ReviewflowBlockers = NonNullable<BlockedMergeReasonParams["reviewflowPr"]>;

const reviewflowPr = (
  overrides: Partial<ReviewflowBlockers> = {},
): ReviewflowBlockers => ({
  checks: {
    conclusion: "passed",
    passed: 3,
    failed: 0,
    pending: 0,
    running: 0,
    failedNames: [],
    checkRuns: null,
    statuses: null,
  },
  unresolvedThreads: 0,
  conversationResolutionRequired: false,
  ...overrides,
});

const approved: BlockedMergeReasonParams["pullRequest"] = {
  reviewDecision: "approved",
  reviews: [],
};

describe("blockedMergeReason", () => {
  it("says an approval is missing", () => {
    expect(
      blockedMergeReason({
        pullRequest: { reviewDecision: "reviewRequired", reviews: [] },
        reviewflowPr: null,
      }),
    ).toBe("Blocked: an approving review is required.");
  });

  it("names who requested changes", () => {
    expect(
      blockedMergeReason({
        pullRequest: {
          reviewDecision: "changesRequested",
          reviews: [
            { author: "alice", state: "changesRequested", submittedAt: null },
            { author: "bob", state: "approved", submittedAt: null },
          ],
        },
        reviewflowPr: null,
      }),
    ).toBe("Blocked: changes requested by @alice.");
  });

  it("names the failing checks, the rest counted", () => {
    expect(
      blockedMergeReason({
        pullRequest: approved,
        reviewflowPr: reviewflowPr({
          checks: {
            ...reviewflowPr().checks,
            conclusion: "failed",
            failed: 4,
            failedNames: ["test (24)", "lint", "build", "e2e"],
          },
        }),
      }),
    ).toBe("Blocked: 4 checks failing: test (24), lint, build +1.");
  });

  it("counts the checks still running", () => {
    expect(
      blockedMergeReason({
        pullRequest: approved,
        reviewflowPr: reviewflowPr({
          checks: {
            ...reviewflowPr().checks,
            conclusion: "inProgress",
            running: 1,
          },
        }),
      }),
    ).toBe("Blocked: 1 check still running.");
  });

  it("counts the unresolved conversations only when the base requires them resolved", () => {
    expect(
      blockedMergeReason({
        pullRequest: approved,
        reviewflowPr: reviewflowPr({
          unresolvedThreads: 2,
          conversationResolutionRequired: true,
        }),
      }),
    ).toBe(
      "Blocked: 2 unresolved conversations (the base branch requires them resolved).",
    );
    expect(
      blockedMergeReason({
        pullRequest: approved,
        reviewflowPr: reviewflowPr({
          unresolvedThreads: 2,
          conversationResolutionRequired: null,
        }),
      }),
    ).toBe("Blocked: required reviews or checks are missing.");
  });

  it("lists every blocker it knows", () => {
    expect(
      blockedMergeReason({
        pullRequest: { reviewDecision: "reviewRequired", reviews: [] },
        reviewflowPr: reviewflowPr({
          checks: {
            ...reviewflowPr().checks,
            conclusion: "failed",
            failedNames: ["lint"],
          },
          unresolvedThreads: 1,
          conversationResolutionRequired: true,
        }),
      }),
    ).toBe(
      "Blocked: an approving review is required; 1 check failing: lint; 1 unresolved conversation (the base branch requires them resolved).",
    );
  });

  it("falls back to a generic reason without reviewflow nor review decision", () => {
    expect(
      blockedMergeReason({ pullRequest: approved, reviewflowPr: null }),
    ).toBe("Blocked: required reviews or checks are missing.");
  });
});
