import { describe, expect, it } from "vitest";
import type { SubmittedReview, ToReviewDatesOptions } from "./reviewDates.ts";
import { countTimesSentBack, toReviewDates } from "./reviewDates.ts";

const author = { id: 1, login: "ada", type: "User" };
const bob = { id: 2, login: "bob", type: "User" };
const carol = { id: 3, login: "carol", type: "User" };
const passerby = { id: 4, login: "passerby", type: "User" };
const copilot = { id: 5, login: "copilot[bot]", type: "Bot" };
const machineUser = { id: 6, login: "ci", type: "User" };

const at = (hour: number): Date => new Date(Date.UTC(2026, 11, 7, hour));

const review = (
  reviewer: SubmittedReview["reviewer"],
  state: string,
  hour: number,
  commitId: string | null = `commit-${hour}`,
): SubmittedReview => ({ reviewer, state, submittedAt: at(hour), commitId });

const datesOf = (
  reviews: SubmittedReview[],
  overrides: Partial<ToReviewDatesOptions> = {},
) =>
  toReviewDates({
    reviews,
    authorId: author.id,
    countedReviewerIds: new Set([bob.id, carol.id]),
    botUsersContext: {
      options: { botUsers: [{ id: machineUser.id, login: "ci" }] },
    },
    ...overrides,
  });

describe("firstReviewedAt", () => {
  it.each(["APPROVED", "CHANGES_REQUESTED", "COMMENTED", "DISMISSED"])(
    "is the first review submitted, %s included",
    (state) => {
      expect(
        datesOf([review(bob, state, 9), review(carol, "COMMENTED", 10)])
          .firstReviewedAt,
      ).toEqual(at(9));
    },
  );

  it("is not the author replying in a thread", () => {
    expect(
      datesOf([review(author, "COMMENTED", 8), review(bob, "COMMENTED", 9)])
        .firstReviewedAt,
    ).toEqual(at(9));
  });

  it("is not a bot, nor an account the options treat as one", () => {
    expect(
      datesOf([
        review(copilot, "COMMENTED", 7),
        review(machineUser, "APPROVED", 8),
        review(bob, "COMMENTED", 9),
      ]).firstReviewedAt,
    ).toEqual(at(9));
  });

  it("counts everyone when the author is unknown", () => {
    expect(
      datesOf([review(bob, "COMMENTED", 9)], { authorId: undefined })
        .firstReviewedAt,
    ).toEqual(at(9));
  });
});

describe("approvedAt", () => {
  const approvedAtOf = (...reviews: SubmittedReview[]): Date | undefined =>
    datesOf(reviews).approvedAt;

  it("is the first approval standing, not the ones added to it", () => {
    expect(
      approvedAtOf(review(bob, "APPROVED", 9), review(carol, "APPROVED", 11)),
    ).toEqual(at(9));
  });

  it("is not moved by a comment of the approver", () => {
    expect(
      approvedAtOf(review(bob, "APPROVED", 9), review(bob, "COMMENTED", 10)),
    ).toEqual(at(9));
  });

  it("waits for the changes requested by someone else to be settled", () => {
    expect(
      approvedAtOf(
        review(carol, "CHANGES_REQUESTED", 8),
        review(bob, "APPROVED", 9),
        review(carol, "APPROVED", 12),
      ),
    ).toEqual(at(12));
  });

  it("is absent while changes are requested, even after an approval", () => {
    expect(
      approvedAtOf(
        review(bob, "APPROVED", 9),
        review(carol, "CHANGES_REQUESTED", 10),
      ),
    ).toBeUndefined();
  });

  it("starts over with the approval following a dismissed one", () => {
    expect(
      approvedAtOf(review(bob, "DISMISSED", 9), review(bob, "APPROVED", 14)),
    ).toEqual(at(14));
  });

  it("no longer waits for changes requested, then dismissed", () => {
    expect(
      approvedAtOf(review(carol, "DISMISSED", 8), review(bob, "APPROVED", 9)),
    ).toEqual(at(9));
  });

  it("ignores an approval that does not count", () => {
    expect(
      approvedAtOf(review(passerby, "APPROVED", 8), review(bob, "APPROVED", 9)),
    ).toEqual(at(9));
    expect(approvedAtOf(review(passerby, "APPROVED", 8))).toBeUndefined();
  });
});

describe("countTimesSentBack", () => {
  const countOf = (...reviews: SubmittedReview[]): number | undefined =>
    countTimesSentBack({
      reviews,
      authorId: author.id,
      botUsersContext: { options: { botUsers: [] } },
    });

  it("counts the commits changes were requested on, not the requests", () => {
    expect(
      countOf(
        review(bob, "CHANGES_REQUESTED", 8, "a"),
        review(carol, "CHANGES_REQUESTED", 9, "a"),
        review(bob, "CHANGES_REQUESTED", 12, "b"),
        review(bob, "APPROVED", 14, "c"),
      ),
    ).toBe(2);
  });

  it("counts apart the requests on commits github forgot", () => {
    expect(
      countOf(
        review(bob, "CHANGES_REQUESTED", 8, null),
        review(bob, "CHANGES_REQUESTED", 9, null),
      ),
    ).toBe(2);
  });

  it("ignores bots, and what was not a request", () => {
    expect(
      countOf(
        review(copilot, "CHANGES_REQUESTED", 8),
        review(bob, "COMMENTED", 9),
        review(carol, "DISMISSED", 10),
      ),
    ).toBe(0);
  });

  it("is unknown without a review", () => {
    expect(countOf()).toBeUndefined();
  });
});

it("dates nothing without a review", () => {
  expect(datesOf([])).toEqual({});
});
