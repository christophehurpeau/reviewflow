import { describe, expect, it } from "vitest";
import type { MyPrsList, ReviewProgress } from "./Pr.ts";
import {
  selectPrRowAction,
  selectReviewRequestAction,
} from "./selectPrRowAction.ts";

type Pr = Parameters<typeof selectPrRowAction>[0];

const author = { id: 1, login: "chris" };
const assignee = { id: 2, login: "linus" };
const reviewer = { id: 3, login: "grace" };

const passed: Pr["checks"] = {
  conclusion: "passed",
  runningCount: 0,
  failedNames: [],
};

const actionOf = (
  bucket: MyPrsList,
  currentUserId: number | undefined,
  pr: Partial<Pr> = {},
): ReturnType<typeof selectPrRowAction> =>
  selectPrRowAction(
    {
      creator: author,
      assignees: [assignee],
      isReadyToMerge: false,
      canEnableAutoMerge: false,
      checks: passed,
      lintFailed: false,
      reviewersToAskAgain: [],
      ...pr,
    },
    { bucket, currentUserId },
  );

describe("selectPrRowAction", () => {
  it("starts a requested review, and reviews the changes once the viewer decided", () => {
    const reRequested = (viewerReviewProgress?: ReviewProgress) =>
      actionOf("re-requested-reviews", reviewer.id, { viewerReviewProgress });

    expect(actionOf("requested-reviews", reviewer.id)).toBe("startReview");
    expect(
      actionOf("requested-reviews", reviewer.id, {
        viewerReviewProgress: "started",
      }),
    ).toBeNull();
    expect(reRequested("decided")).toBe("reviewChanges");
    expect(reRequested("started")).toBeNull();
    // from an older server
    expect(reRequested()).toBeNull();
  });

  it("merges for the author and the assignees only", () => {
    const ready = { isReadyToMerge: true };

    expect(actionOf("ready-to-merge", author.id, ready)).toBe("merge");
    expect(actionOf("ready-to-merge", assignee.id, ready)).toBe("merge");
    expect(actionOf("ready-to-merge", reviewer.id, ready)).toBeNull();
    expect(actionOf("ready-to-merge", undefined, ready)).toBeNull();
  });

  it.each(["passed", "unknown"] as const)(
    "merges rather than enabling an auto-merge when the checks are %s",
    (conclusion) => {
      expect(
        actionOf("ready-to-merge", author.id, {
          isReadyToMerge: true,
          canEnableAutoMerge: true,
          checks: { ...passed, conclusion },
        }),
      ).toBe("merge");
    },
  );

  it.each<[string, Partial<Pr>]>([
    ["checks run", { checks: { ...passed, conclusion: "in-progress" } }],
    ["checks failed", { checks: { ...passed, conclusion: "failed" } }],
    ["the lint failed", { lintFailed: true }],
  ])(
    "keeps the auto-merge of a ready pull request while %s, and merges where there is none",
    (_, waiting) => {
      const ready = { isReadyToMerge: true, ...waiting };

      expect(
        actionOf("ready-to-merge", author.id, {
          ...ready,
          canEnableAutoMerge: true,
        }),
      ).toBe("enableAutoMerge");
      expect(actionOf("ready-to-merge", author.id, ready)).toBe("merge");
      expect(
        actionOf("ready-to-merge", assignee.id, {
          ...ready,
          canEnableAutoMerge: true,
        }),
      ).toBe("merge");
    },
  );

  it("enables an auto-merge for the author only, while it waits", () => {
    const pr = { canEnableAutoMerge: true };

    expect(actionOf("waiting-for-review", author.id, pr)).toBe(
      "enableAutoMerge",
    );
    expect(actionOf("waiting-for-review", assignee.id, pr)).toBeNull();
    expect(actionOf("changes-requested", author.id, pr)).toBeNull();
  });

  it("asks again who requested changes, for the author and the assignees", () => {
    const pr = { reviewersToAskAgain: [reviewer] };

    expect(actionOf("changes-requested", author.id, pr)).toBe("requestReview");
    expect(actionOf("changes-requested", assignee.id, pr)).toBe(
      "requestReview",
    );
    expect(actionOf("changes-requested", reviewer.id, pr)).toBeNull();
  });

  it("does not offer an assignee to ask themselves again", () => {
    expect(
      actionOf("changes-requested", assignee.id, {
        reviewersToAskAgain: [assignee],
      }),
    ).toBeNull();
  });

  it("asks again rather than enabling an auto-merge that waits for it", () => {
    expect(
      actionOf("waiting-for-review", author.id, {
        reviewersToAskAgain: [reviewer],
        canEnableAutoMerge: true,
      }),
    ).toBe("requestReview");
  });

  it("offers nothing when there is nothing to do", () => {
    expect(actionOf("ready-to-merge", author.id)).toBeNull();
    expect(actionOf("closed", author.id)).toBeNull();
  });
});

describe("selectReviewRequestAction", () => {
  it("offers to start only what was not started", () => {
    expect(selectReviewRequestAction({})).toBe("startReview");
    expect(selectReviewRequestAction({ viewerReviewProgress: "none" })).toBe(
      "startReview",
    );
    expect(
      selectReviewRequestAction({ viewerReviewProgress: "started" }),
    ).toBeNull();
    expect(selectReviewRequestAction({ viewerReviewProgress: "decided" })).toBe(
      "reviewChanges",
    );
  });
});
