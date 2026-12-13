import { describe, expect, it } from "vitest";
import type { PrReviewDecision, PrState } from "../types/entities.ts";
import {
  checksConclusionOnHead,
  prHasConflicts,
  prNumberOf,
  prStatus,
  prStatusLabels,
  prUrl,
  pullRequestOfUrl,
  reviewflowPrStatus,
} from "./prStatus.ts";

describe("prNumberOf", () => {
  it("reads a number, a #number and a url of the repository", () => {
    expect(prNumberOf(" 67 ", "owner/repo")).toBe(67);
    expect(prNumberOf("#67", "owner/repo")).toBe(67);
    expect(
      prNumberOf("https://github.com/Owner/Repo/pull/67/files", "owner/repo"),
    ).toBe(67);
  });

  it("refuses another repository's url and text naming no pull request", () => {
    expect(
      prNumberOf("https://github.com/other/repo/pull/67", "owner/repo"),
    ).toBe("that pull request is not in owner/repo");
    expect(prNumberOf("feat/branch", "owner/repo")).toBeTypeOf("string");
    expect(prNumberOf("0", "owner/repo")).toBeTypeOf("string");
    expect(
      prNumberOf("https://github.com/owner/repo/issues/67", "owner/repo"),
    ).toBeTypeOf("string");
  });
});

const status = (state: PrState, reviewDecision: PrReviewDecision = null) =>
  prStatus({ state, reviewDecision });

describe("prStatus", () => {
  /**
   * "open" is never shown: it says nothing the branch did not already say, and
   * where the review stands is the whole question.
   */
  it("describes an open pull request by where its review stands", () => {
    expect(status("open", "approved")).toBe("approved");
    expect(status("open", "changesRequested")).toBe("changesRequested");
    expect(status("open", "reviewRequired")).toBe("waitingReview");
  });

  /**
   * A real distinction: nothing was required and nobody was asked — nobody is
   * coming — against a required review that is somebody else's turn.
   */
  it("tells no reviewers apart from waiting review", () => {
    expect(status("open", null)).toBe("noReviewers");
    expect(status("open", "reviewRequired")).toBe("waitingReview");
  });

  it("keeps draft, merged and closed whatever the last review said", () => {
    expect(status("draft", "reviewRequired")).toBe("draft");
    expect(status("merged", "approved")).toBe("merged");
    expect(status("closed", "approved")).toBe("closed");
  });

  it("labels every status without leaving a camelCase one visible", () => {
    for (const label of Object.values(prStatusLabels)) {
      expect(label).toMatch(/^[a-z]+( [a-z]+)*$/u);
    }
  });
});

describe("reviewflowPrStatus", () => {
  it("shows failing checks over a review awaited or given", () => {
    for (const reviewState of [
      "requested",
      "approved",
      "none",
      null,
    ] as const) {
      expect(
        reviewflowPrStatus({
          state: "open",
          reviewState,
          checksConclusion: "failed",
        }),
      ).toBe("checksFailing");
    }
  });

  it("keeps changes requested, and a finished pull request, over failing checks", () => {
    expect(
      reviewflowPrStatus({
        state: "open",
        reviewState: "changesRequested",
        checksConclusion: "failed",
      }),
    ).toBe("changesRequested");
    expect(
      reviewflowPrStatus({
        state: "merged",
        reviewState: "approved",
        checksConclusion: "failed",
      }),
    ).toBe("merged");
  });

  it("describes the review while the checks pass, run or are unknown", () => {
    for (const checksConclusion of [
      "passed",
      "inProgress",
      "unknown",
      null,
    ] as const) {
      expect(
        reviewflowPrStatus({
          state: "open",
          reviewState: "requested",
          checksConclusion,
        }),
      ).toBe("waitingReview");
    }
  });
});

describe("checksConclusionOnHead", () => {
  it("gives reviewflow's verdict for the head GitHub shows", () => {
    expect(
      checksConclusionOnHead(
        { headSha: "abc", checksConclusion: "failed" },
        "abc",
      ),
    ).toBe("failed");
  });

  it("gives none for another head, or a head reviewflow does not name", () => {
    expect(
      checksConclusionOnHead(
        { headSha: "abc", checksConclusion: "failed" },
        "def",
      ),
    ).toBe(null);
    expect(
      checksConclusionOnHead(
        { headSha: null, checksConclusion: "failed" },
        "abc",
      ),
    ).toBe(null);
    expect(checksConclusionOnHead(null, "abc")).toBe(null);
  });
});

describe("prUrl", () => {
  it("builds the pull request url from the repo and the number", () => {
    expect(prUrl("owner/repo", 42)).toBe(
      "https://github.com/owner/repo/pull/42",
    );
  });
});

describe("prHasConflicts", () => {
  it("flags a conflicting pull request that can still be merged", () => {
    expect(prHasConflicts({ state: "open", mergeable: "conflicting" })).toBe(
      true,
    );
    expect(prHasConflicts({ state: "draft", mergeable: "conflicting" })).toBe(
      true,
    );
  });

  it("ignores a finished one, and one GitHub has not computed", () => {
    expect(prHasConflicts({ state: "closed", mergeable: "conflicting" })).toBe(
      false,
    );
    expect(prHasConflicts({ state: "open", mergeable: "unknown" })).toBe(false);
  });
});

describe("pullRequestOfUrl", () => {
  it("reads the repository and number", () => {
    expect(
      pullRequestOfUrl("https://github.com/christophehurpeau/vigie/pull/42"),
    ).toEqual({ ownerRepo: "christophehurpeau/vigie", number: 42 });
  });

  it("reads a tab, a query or an anchor of the pull request", () => {
    for (const url of [
      "https://github.com/owner/repo/pull/7/files",
      "https://github.com/owner/repo/pull/7/commits/abc123",
      "https://github.com/owner/repo/pull/7?w=1",
      "https://github.com/owner/repo/pull/7#issuecomment-1",
    ]) {
      expect(pullRequestOfUrl(url)).toEqual({
        ownerRepo: "owner/repo",
        number: 7,
      });
    }
  });

  it("answers null for any other GitHub url", () => {
    for (const url of [
      "https://github.com/owner/repo",
      "https://github.com/owner/repo/issues/7",
      "https://github.com/owner/repo/pull/new/branch",
      "https://github.com/owner/repo/pull/0",
      "https://gist.github.com/owner/repo/pull/7",
      "https://example.com/owner/repo/pull/7",
    ]) {
      expect(pullRequestOfUrl(url)).toBeNull();
    }
  });
});
