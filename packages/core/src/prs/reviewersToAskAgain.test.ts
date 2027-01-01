import { describe, expect, test } from "vitest";
import type { ReviewersGroupedByState } from "../models/ReviewersGroupedByState.ts";
import { getReviewersToAskAgain } from "./reviewersToAskAgain.ts";

const alice = { id: 1, login: "alice", type: "User" };
const decidedAt = new Date("2026-02-01T09:00:00Z");
const before = new Date("2026-02-01T08:00:00Z");
const after = new Date("2026-02-01T10:00:00Z");

const buildReviews = (
  overrides: Partial<ReviewersGroupedByState> = {},
): ReviewersGroupedByState => ({
  teamReviewRequested: [],
  reviewRequested: [],
  approved: [],
  changesRequested: [alice],
  dismissed: [],
  commented: [],
  reviewed: [{ ...alice, endedAt: decidedAt }],
  ...overrides,
});

const ask = (
  overrides: Partial<Parameters<typeof getReviewersToAskAgain>[0]> = {},
) =>
  getReviewersToAskAgain({
    isClosed: false,
    reviews: buildReviews(),
    lastPushes: [
      { userId: 2, at: before },
      { userId: null, at: after },
    ],
    ...overrides,
  });

describe("getReviewersToAskAgain", () => {
  test("lists who requested changes before the last push", () => {
    expect(ask()).toEqual([alice]);
  });

  test.each<[string, Parameters<typeof ask>[0]]>([
    ["nothing was ever pushed", { lastPushes: undefined }],
    ["the last push is older", { lastPushes: [{ userId: 2, at: before }] }],
    ["the pull request is closed", { isClosed: true }],
    [
      "they no longer request changes",
      {
        reviews: buildReviews({ changesRequested: [], approved: [alice] }),
      },
    ],
    [
      "the date of their decision is unknown",
      { reviews: buildReviews({ reviewed: [alice] }) },
    ],
    [
      "they are a bot",
      {
        reviews: buildReviews({
          changesRequested: [{ ...alice, type: "Bot" }],
        }),
      },
    ],
  ])("lists nobody when %s", (_, overrides) => {
    expect(ask(overrides)).toEqual([]);
  });
});
