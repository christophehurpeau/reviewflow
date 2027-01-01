import { describe, expect, it } from "vitest";
import type { MergeBlockersParams } from "./merge-blockers.ts";
import { mergeBlockReason, mergeBlockerLines } from "./merge-blockers.ts";

type ReviewflowBlockers = NonNullable<MergeBlockersParams["reviewflowPr"]>;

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
    failedChecksAndStatuses: [],
    checkRuns: null,
    statuses: null,
  },
  requestedReviewers: [],
  reRequestedReviewers: [],
  requestedTeams: [],
  unresolvedThreads: 0,
  conversationResolutionRequired: false,
  ...overrides,
});

const blocked = (
  overrides: Partial<MergeBlockersParams["pullRequest"]> = {},
): MergeBlockersParams["pullRequest"] => ({
  mergeMethods: ["squash"],
  mergeState: "blocked",
  reviewDecision: "approved",
  reviews: [],
  ...overrides,
});

const failingChecks = reviewflowPr({
  checks: {
    ...reviewflowPr().checks,
    conclusion: "failed",
    failed: 4,
    failedNames: ["test (24)", "lint", "build", "e2e"],
  },
});

describe("mergeBlockReason", () => {
  it("says an approval is missing", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked({ reviewDecision: "reviewRequired" }),
        reviewflowPr: null,
      }),
    ).toBe("Blocked: an approving review is required.");
  });

  it("names who requested changes", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked({
          reviewDecision: "changesRequested",
          reviews: [
            { author: "alice", state: "changesRequested", submittedAt: null },
            { author: "bob", state: "approved", submittedAt: null },
          ],
        }),
        reviewflowPr: null,
      }),
    ).toBe("Blocked: changes requested by @alice.");
  });

  it("names the reviews reviewflow awaits when GitHub states no decision", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked({ reviewDecision: null }),
        reviewflowPr: reviewflowPr({
          requestedReviewers: ["alice"],
          reRequestedReviewers: ["bob"],
          requestedTeams: ["Core"],
        }),
      }),
    ).toBe("Blocked: a review is awaited from @alice, @bob, the Core team.");
  });

  it("keeps GitHub's review decision over the awaited reviews", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked({ reviewDecision: "reviewRequired" }),
        reviewflowPr: reviewflowPr({ requestedReviewers: ["alice"] }),
      }),
    ).toBe("Blocked: an approving review is required.");
  });

  it("names the failing checks, the rest counted", () => {
    expect(
      mergeBlockReason({ pullRequest: blocked(), reviewflowPr: failingChecks }),
    ).toBe("Blocked: 4 checks failing: test (24), lint, build +1.");
  });

  it("counts the checks still running", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked(),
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
      mergeBlockReason({
        pullRequest: blocked(),
        reviewflowPr: reviewflowPr({
          unresolvedThreads: 2,
          conversationResolutionRequired: true,
        }),
      }),
    ).toBe(
      "Blocked: 2 unresolved conversations (the base branch requires them resolved).",
    );
    expect(
      mergeBlockReason({
        pullRequest: blocked(),
        reviewflowPr: reviewflowPr({
          unresolvedThreads: 2,
          conversationResolutionRequired: null,
        }),
      }),
    ).toBe("Blocked: required reviews or checks are missing.");
  });

  it("falls back to a generic reason without reviewflow nor review decision", () => {
    expect(
      mergeBlockReason({ pullRequest: blocked(), reviewflowPr: null }),
    ).toBe("Blocked: required reviews or checks are missing.");
  });

  it("says why for the other states, and nothing for a mergeable one", () => {
    expect(
      mergeBlockReason({
        pullRequest: blocked({ mergeState: "behind" }),
        reviewflowPr: null,
      }),
    ).toBe("The branch is behind its base: update it first.");
    expect(
      mergeBlockReason({
        pullRequest: blocked({ mergeMethods: [] }),
        reviewflowPr: null,
      }),
    ).toBe("The repository allows no merge method.");
    expect(
      mergeBlockReason({
        pullRequest: blocked({ mergeState: "clean" }),
        reviewflowPr: null,
      }),
    ).toBeNull();
  });
});

describe("mergeBlockerLines", () => {
  it("lists each blocker but the checks as a sentence", () => {
    expect(
      mergeBlockerLines({
        pullRequest: blocked({ reviewDecision: "reviewRequired" }),
        reviewflowPr: reviewflowPr({
          checks: failingChecks.checks,
          unresolvedThreads: 1,
          conversationResolutionRequired: true,
        }),
      }),
    ).toEqual([
      "An approving review is required.",
      "1 unresolved conversation (the base branch requires them resolved).",
    ]);
  });

  it("is empty when only the checks block, not the generic reason", () => {
    expect(
      mergeBlockerLines({
        pullRequest: blocked(),
        reviewflowPr: reviewflowPr({
          checks: {
            ...reviewflowPr().checks,
            conclusion: "inProgress",
            running: 6,
          },
        }),
      }),
    ).toEqual([]);
  });

  it("is the generic reason when nothing known blocks", () => {
    expect(
      mergeBlockerLines({ pullRequest: blocked(), reviewflowPr: null }),
    ).toEqual(["Required reviews or checks are missing."]);
  });

  it("is the state's reason outside blocked, and empty once mergeable", () => {
    expect(
      mergeBlockerLines({
        pullRequest: blocked({ mergeState: "dirty" }),
        reviewflowPr: null,
      }),
    ).toEqual(["The branch has conflicts that must be resolved."]);
    expect(
      mergeBlockerLines({
        pullRequest: blocked({ mergeState: "unstable" }),
        reviewflowPr: null,
      }),
    ).toEqual([]);
  });
});
