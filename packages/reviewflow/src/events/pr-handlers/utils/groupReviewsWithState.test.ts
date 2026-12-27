import { describe, expect, it } from "vitest";
import {
  createEmptyReviews,
  groupReviewsState,
} from "./groupReviewsWithState.ts";

const chris = { id: 42, login: "chris", type: "User" };
const dan = { id: 7, login: "dan", type: "User" };
const requestedAt = new Date("2026-03-01T09:00:00Z");
const now = new Date("2026-03-02T09:00:00Z");
const noApprover = new Set<number>();

const requestedState = (...reviewers: (typeof chris)[]) => ({
  reviewersWithState: reviewers.map((reviewer) => ({
    ...reviewer,
    state: "REVIEW_REQUESTED" as const,
  })),
  requestedReviewers: reviewers,
  requestedTeam: [],
});

describe("groupReviewsState requestedAt", () => {
  it("dates the request the event is about", () => {
    const reviews = groupReviewsState(
      requestedState(chris),
      createEmptyReviews(),
      noApprover,
      { reviewerId: chris.id, at: now, isByThisBot: false },
    );

    expect(reviews.reviewRequested).toEqual([{ ...chris, requestedAt: now }]);
  });

  it("carries over the date of requests already pending", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [{ ...dan, requestedAt }],
    };

    const reviews = groupReviewsState(
      requestedState(dan, chris),
      previous,
      noApprover,
      { reviewerId: chris.id, at: now, isByThisBot: false },
    );

    expect(reviews.reviewRequested).toEqual([
      { ...dan, requestedAt },
      { ...chris, requestedAt: now },
    ]);
  });

  it("never invents a date for a request it did not see", () => {
    const reviews = groupReviewsState(
      requestedState(chris),
      undefined,
      noApprover,
    );

    expect(reviews.reviewRequested).toEqual([chris]);
    expect(reviews.reviewRequested[0]).not.toHaveProperty("requestedAt");
  });

  it("drops the date with a request that is no longer pending", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [{ ...chris, requestedAt }],
    };

    const reviews = groupReviewsState(
      {
        reviewersWithState: [
          { ...chris, state: "APPROVED", authorAssociation: "MEMBER" },
        ],
        requestedReviewers: [],
        requestedTeam: [],
      },
      previous,
      new Set([chris.id]),
    );

    expect(reviews.reviewRequested).toEqual([]);
    expect(reviews.approved).toEqual([chris]);
  });

  it("dates a request asked again over a review already submitted", () => {
    const submittedAt = new Date("2026-02-01T09:00:00Z");
    const reviews = groupReviewsState(
      {
        reviewersWithState: [
          {
            ...chris,
            state: "REVIEW_REQUESTED",
            review: { endedAt: submittedAt, submittedAt },
          },
        ],
        requestedReviewers: [chris],
        requestedTeam: [],
      },
      undefined,
      noApprover,
      { reviewerId: chris.id, at: now, isByThisBot: false },
    );

    expect(reviews.reviewRequested).toEqual([{ ...chris, requestedAt: now }]);
    expect(reviews.reviewed).toEqual([
      { ...chris, endedAt: submittedAt, submittedAt },
    ]);
  });
});

describe("groupReviewsState isRequestedByThisBot", () => {
  it("tags the request the event is about when reviewflow made it", () => {
    const reviews = groupReviewsState(
      requestedState(chris),
      createEmptyReviews(),
      noApprover,
      { reviewerId: chris.id, at: now, isByThisBot: true },
    );

    expect(reviews.reviewRequested).toEqual([
      { ...chris, requestedAt: now, isRequestedByThisBot: true },
    ]);
  });

  it("carries over the tag of a request still pending", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [
        { ...chris, requestedAt, isRequestedByThisBot: true as const },
      ],
    };

    const reviews = groupReviewsState(
      requestedState(chris, dan),
      previous,
      noApprover,
      { reviewerId: dan.id, at: now, isByThisBot: false },
    );

    expect(reviews.reviewRequested).toEqual([
      { ...chris, requestedAt, isRequestedByThisBot: true },
      { ...dan, requestedAt: now },
    ]);
  });

  it("drops the tag when a person requests the same reviewer again", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [
        { ...chris, requestedAt, isRequestedByThisBot: true as const },
      ],
    };

    const reviews = groupReviewsState(
      requestedState(chris),
      previous,
      noApprover,
      { reviewerId: chris.id, at: now, isByThisBot: false },
    );

    expect(reviews.reviewRequested).toEqual([{ ...chris, requestedAt: now }]);
  });

  it("drops the tag with a request answered by a review", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [
        { ...chris, requestedAt, isRequestedByThisBot: true as const },
      ],
    };

    const commented = groupReviewsState(
      {
        reviewersWithState: [{ ...chris, state: "CHANGES_REQUESTED" }],
        requestedReviewers: [],
        requestedTeam: [],
      },
      previous,
      noApprover,
    );
    const requestedAgain = groupReviewsState(
      requestedState(chris),
      commented,
      noApprover,
    );

    expect(requestedAgain.reviewRequested).toEqual([chris]);
  });
});

describe("groupReviewsState approvals", () => {
  it("groups an approval that does not count as a comment", () => {
    const reviews = groupReviewsState(
      {
        reviewersWithState: [
          { ...chris, state: "APPROVED" },
          { ...dan, state: "APPROVED" },
        ],
        requestedReviewers: [],
        requestedTeam: [],
      },
      undefined,
      new Set([chris.id]),
    );

    expect(reviews.approved).toEqual([chris]);
    expect(reviews.commented).toEqual([dan]);
  });
});

describe("groupReviewsState decisions", () => {
  const changesRequestedState = {
    reviewersWithState: [{ ...chris, state: "CHANGES_REQUESTED" as const }],
    requestedReviewers: [],
    requestedTeam: [],
  };

  it("groups a request for changes that does not count as a comment", () => {
    const reviews = groupReviewsState(
      changesRequestedState,
      undefined,
      noApprover,
    );
    expect(reviews.changesRequested).toEqual([]);
    expect(reviews.commented).toEqual([chris]);
  });

  it("keeps a request for changes that counts", () => {
    const reviews = groupReviewsState(
      changesRequestedState,
      undefined,
      new Set([chris.id]),
    );
    expect(reviews.changesRequested).toEqual([chris]);
  });
});
