import { describe, expect, it } from "vitest";
import {
  createEmptyReviews,
  groupReviewsState,
} from "./groupReviewsWithState.ts";

const chris = { id: 42, login: "chris", type: "User" };
const dan = { id: 7, login: "dan", type: "User" };
const requestedAt = new Date("2026-03-01T09:00:00Z");
const now = new Date("2026-03-02T09:00:00Z");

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
      { reviewerId: chris.id, at: now },
    );

    expect(reviews.reviewRequested).toEqual([{ ...chris, requestedAt: now }]);
  });

  it("carries over the date of requests already pending", () => {
    const previous = {
      ...createEmptyReviews(),
      reviewRequested: [{ ...dan, requestedAt }],
    };

    const reviews = groupReviewsState(requestedState(dan, chris), previous, {
      reviewerId: chris.id,
      at: now,
    });

    expect(reviews.reviewRequested).toEqual([
      { ...dan, requestedAt },
      { ...chris, requestedAt: now },
    ]);
  });

  it("never invents a date for a request it did not see", () => {
    const reviews = groupReviewsState(requestedState(chris), undefined);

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
      { reviewerId: chris.id, at: now },
    );

    expect(reviews.reviewRequested).toEqual([{ ...chris, requestedAt: now }]);
    expect(reviews.reviewed).toEqual([
      { id: 42, login: "chris", endedAt: submittedAt, submittedAt },
    ]);
  });
});

describe("groupReviewsState approvals", () => {
  const approvalsBy = (
    ...reviewers: { authorAssociation?: string; type: string }[]
  ) =>
    groupReviewsState(
      {
        reviewersWithState: reviewers.map((reviewer, index) => ({
          id: index,
          login: `reviewer-${index}`,
          state: "APPROVED" as const,
          ...reviewer,
        })),
        requestedReviewers: [],
        requestedTeam: [],
      },
      undefined,
    );

  it("counts approvals from users with access to the repository", () => {
    const reviews = approvalsBy(
      { type: "User", authorAssociation: "OWNER" },
      { type: "User", authorAssociation: "MEMBER" },
      { type: "User", authorAssociation: "COLLABORATOR" },
    );

    expect(reviews.approved.map(({ login }) => login)).toEqual([
      "reviewer-0",
      "reviewer-1",
      "reviewer-2",
    ]);
  });

  it("does not count an approval from an outsider", () => {
    const reviews = approvalsBy(
      { type: "User", authorAssociation: "NONE" },
      { type: "User", authorAssociation: "CONTRIBUTOR" },
      { type: "User", authorAssociation: "FIRST_TIME_CONTRIBUTOR" },
      { type: "User" },
    );

    expect(reviews.approved).toEqual([]);
    expect(reviews.commented).toHaveLength(4);
  });

  it("counts the approval of reviewflow", () => {
    const reviews = groupReviewsState(
      {
        reviewersWithState: [
          {
            id: 1,
            login: "reviewflow-dev[bot]",
            type: "Bot",
            state: "APPROVED",
            authorAssociation: "NONE",
          },
        ],
        requestedReviewers: [],
        requestedTeam: [],
      },
      undefined,
    );

    expect(reviews.approved).toHaveLength(1);
  });

  it("does not count an approval from another app", () => {
    const reviews = approvalsBy(
      { type: "Bot", authorAssociation: "NONE" },
      { type: "Bot", authorAssociation: "MEMBER" },
    );

    expect(reviews.approved).toEqual([]);
  });
});
