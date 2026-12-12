import { describe, expect, it } from "vitest";
import type { PullRequestRef } from "../api/pullRequest.ts";
import {
  answeredReviewHoldMs,
  createAnsweredReviewHolds,
} from "./answeredReviews.ts";

const reviewed = { ownerRepo: "Owner/Repo", number: 1 };

const setup = () => {
  const state = {
    viewer: "Me" as string | null,
    requested: [{ ownerRepo: "owner/repo", number: 1 }] as PullRequestRef[],
    time: Date.parse("2026-11-06T10:00:00.000Z"),
  };
  const holds = createAnsweredReviewHolds({
    viewer: () => state.viewer,
    isReviewRequested: (ref) =>
      state.requested.some(
        (requested) =>
          requested.number === ref.number &&
          requested.ownerRepo.toLowerCase() === ref.ownerRepo.toLowerCase(),
      ),
    now: () => state.time,
  });
  return { state, holds };
};

describe("createAnsweredReviewHolds", () => {
  it("holds a review request the viewer answered until reviewflow drops it", () => {
    const { state, holds } = setup();
    expect(holds.reviewSubmitted({ ...reviewed, reviewer: "me" })).toBe(true);
    expect(holds.held()).toEqual([reviewed]);

    // a read made before reviewflow processed the review's webhook
    holds.forgetCaughtUp();
    expect(holds.held()).toEqual([reviewed]);

    state.requested = [];
    holds.forgetCaughtUp();
    expect(holds.held()).toEqual([]);

    // requested again later: reviewflow's board is followed again
    state.requested = [reviewed];
    holds.forgetCaughtUp();
    expect(holds.held()).toEqual([]);
  });

  it("ignores a review GitHub attributed to another login, or made without a token", () => {
    const { state, holds } = setup();
    expect(holds.reviewSubmitted({ ...reviewed, reviewer: "someone" })).toBe(
      false,
    );
    state.viewer = null;
    expect(holds.reviewSubmitted({ ...reviewed, reviewer: "me" })).toBe(false);
    expect(holds.held()).toEqual([]);
  });

  it("does not hold a pull request off the review requests for later", () => {
    const { state, holds } = setup();
    state.requested = [];
    expect(holds.reviewSubmitted({ ...reviewed, reviewer: "me" })).toBe(false);
    state.requested = [reviewed];
    expect(holds.held()).toEqual([]);
  });

  it("releases the request after the hold when reviewflow never drops it", () => {
    const { state, holds } = setup();
    holds.reviewSubmitted({ ...reviewed, reviewer: "me" });
    state.time += answeredReviewHoldMs - 1;
    expect(holds.held()).toEqual([reviewed]);
    state.time += 1;
    expect(holds.held()).toEqual([]);
  });

  it("holds a pull request reviewed twice once, from the second review", () => {
    const { state, holds } = setup();
    holds.reviewSubmitted({ ...reviewed, reviewer: "me" });
    state.time += answeredReviewHoldMs - 1;
    holds.reviewSubmitted({
      ownerRepo: "owner/repo",
      number: 1,
      reviewer: "me",
    });
    expect(holds.held()).toEqual([{ ownerRepo: "owner/repo", number: 1 }]);
    state.time += 1;
    expect(holds.held()).toHaveLength(1);
  });

  it("forgets every hold on clear", () => {
    const { holds } = setup();
    holds.reviewSubmitted({ ...reviewed, reviewer: "me" });
    holds.clear();
    expect(holds.held()).toEqual([]);
  });
});
