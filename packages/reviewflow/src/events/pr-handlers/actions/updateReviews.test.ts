import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewerRequest, ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData.ts";
import { createEmptyReviews } from "../utils/groupReviewsWithState.ts";
import { updateReviews } from "./updateReviews.ts";

const jane = { id: 42, login: "jane" };
const beforeDecline = new Date("2026-12-07T09:00:00Z");
const declinedAt = new Date("2026-12-07T10:00:00Z");
const afterDecline = new Date("2026-12-07T11:00:00Z");
const partialUpdateOne = vi.fn(() => Promise.resolve());

interface Scenario {
  previous: ReviewerRequest[];
  isPending: boolean;
  /** as just read from GitHub, where the event may be older */
  isPendingOnGithub?: boolean;
  reviewedAt?: Date;
  requestedNow?: { at: Date; isByThisBot: boolean };
}

const update = async ({
  previous,
  isPending,
  isPendingOnGithub = isPending,
  reviewedAt,
  requestedNow,
}: Scenario): Promise<ReviewflowPr> => {
  const reviewflowPr = {
    reviews: { ...createEmptyReviews(), reviewRequested: previous },
    reviewDeclines: { [jane.id]: declinedAt, 7: declinedAt },
  } as unknown as ReviewflowPr;
  await updateReviews({
    appContext: {
      mongoStores: { prs: { partialUpdateOne } },
    } as unknown as AppContext,
    pullRequest: {
      requested_reviewers: isPendingOnGithub ? [jane] : [],
    } as unknown as PullRequestFromRestEndpoint,
    reviewflowPr,
    reviewsState: {
      reviewersWithState: [
        {
          ...jane,
          ...(isPending && { state: "REVIEW_REQUESTED" }),
          ...(reviewedAt && { review: { submittedAt: reviewedAt } }),
        },
      ],
      requestedReviewers: isPending ? [jane] : [],
      requestedTeam: [],
      submittedReviews: [],
    },
    countedReviewerIds: new Set(),
    requestedNow: requestedNow && { ...requestedNow, reviewerId: jane.id },
  });
  return reviewflowPr;
};

const pending = { ...jane, requestedAt: beforeDecline };

describe("updateReviews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test.each<[string, Scenario]>([
    ["its removal", { previous: [pending], isPending: false }],
    [
      "another event while its request is pending",
      { previous: [pending], isPending: true },
    ],
    [
      "another event while its request, of an unknown date, is pending",
      { previous: [jane], isPending: true },
    ],
    [
      "a request of reviewflow",
      {
        previous: [],
        isPending: true,
        requestedNow: { at: afterDecline, isByThisBot: true },
      },
    ],
    [
      "an event older than its removal",
      { previous: [], isPending: true, isPendingOnGithub: false },
    ],
    [
      "a review submitted before it",
      { previous: [], isPending: false, reviewedAt: beforeDecline },
    ],
  ])("keeps a decline through %s", async (_name, scenario) => {
    const { reviewDeclines } = await update(scenario);

    expect(reviewDeclines).toEqual({ [jane.id]: declinedAt, 7: declinedAt });
    expect(partialUpdateOne).not.toHaveBeenCalled();
  });

  test.each<[string, Scenario]>([
    [
      "a person asking again",
      {
        previous: [],
        isPending: true,
        requestedNow: { at: afterDecline, isByThisBot: false },
      },
    ],
    [
      "a person asking again, the removal being lost",
      {
        previous: [pending],
        isPending: true,
        requestedNow: { at: afterDecline, isByThisBot: false },
      },
    ],
    [
      "a person asking again, the event of the request being lost",
      { previous: [], isPending: true },
    ],
    [
      "its reviewer submitting a review",
      { previous: [], isPending: false, reviewedAt: afterDecline },
    ],
  ])("ends a decline by %s", async (_name, scenario) => {
    const { reviewDeclines } = await update(scenario);

    expect(reviewDeclines).toEqual({ 7: declinedAt });
    expect(partialUpdateOne).toHaveBeenCalledExactlyOnceWith(
      expect.anything(),
      { $unset: { "reviewDeclines.42": true } },
    );
  });
});
