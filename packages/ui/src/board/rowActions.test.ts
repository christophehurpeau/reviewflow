import { describe, expect, it } from "vitest";
import type { ReviewflowViewerState } from "@reviewflow/sdk";
import { selectBoardRowActions } from "./rowActions.ts";

const viewerState = (
  overrides: Partial<ReviewflowViewerState> = {},
): ReviewflowViewerState => ({
  reviewProgress: "none",
  canDeclineReview: false,
  canMerge: false,
  canRequestReviewAgain: false,
  ...overrides,
});

const mainOf = (
  bucketKey: string,
  overrides?: Partial<ReviewflowViewerState>,
) =>
  selectBoardRowActions({ viewerState: viewerState(overrides) }, bucketKey)
    .main;

describe("selectBoardRowActions", () => {
  it("starts a review asked for the first time", () => {
    expect(mainOf("requested-reviews")).toBe("startReview");
  });

  it("does not start again a review whose row is still in its old bucket", () => {
    expect(
      mainOf("requested-reviews", { reviewProgress: "started" }),
    ).toBeNull();
    expect(mainOf("requested-reviews", { reviewProgress: "decided" })).toBe(
      "reviewChanges",
    );
  });

  it("reviews the changes once asked again after a decision", () => {
    expect(mainOf("re-requested-reviews", { reviewProgress: "decided" })).toBe(
      "reviewChanges",
    );
    expect(
      mainOf("re-requested-reviews", { reviewProgress: "started" }),
    ).toBeNull();
  });

  it.each(["requested-reviews", "re-requested-reviews"])(
    "declines what can be declined in %s",
    (bucketKey) => {
      expect(
        selectBoardRowActions(
          { viewerState: viewerState({ canDeclineReview: true }) },
          bucketKey,
        ).canDecline,
      ).toBe(true);
      expect(
        selectBoardRowActions({ viewerState: viewerState() }, bucketKey)
          .canDecline,
      ).toBe(false);
    },
  );

  it("merges, unless someone is to be asked again first", () => {
    expect(mainOf("ready-to-merge", { canMerge: true })).toBe("merge");
    expect(
      mainOf("changes-requested", {
        canMerge: true,
        canRequestReviewAgain: true,
      }),
    ).toBe("requestReview");
    expect(mainOf("waiting-for-review")).toBeNull();
  });

  it("keeps the review first on a pull request of the viewer", () => {
    expect(mainOf("requested-reviews", { canMerge: true })).toBe("startReview");
  });

  it("declines nothing outside the review requests", () => {
    expect(
      selectBoardRowActions(
        { viewerState: viewerState({ canDeclineReview: true }) },
        "waiting-for-review",
      ).canDecline,
    ).toBe(false);
  });

  it.each([null, undefined])(
    "only starts reviews with a reviewflow that says nothing (%s)",
    (unknown) => {
      const actionsIn = (bucketKey: string) =>
        selectBoardRowActions({ viewerState: unknown }, bucketKey);

      expect(actionsIn("requested-reviews")).toEqual({
        main: "startReview",
        canDecline: false,
      });
      expect(actionsIn("re-requested-reviews")).toEqual({
        main: null,
        canDecline: false,
      });
      expect(actionsIn("ready-to-merge")).toEqual({
        main: null,
        canDecline: false,
      });
    },
  );
});
