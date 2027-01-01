import { describe, expect, it } from "vitest";
import type { ReviewProgress } from "@reviewflow/modules";
import type { ReviewerReview } from "../models/ReviewerReview.ts";
import { getReviewProgress } from "./reviewProgress.ts";

const at = new Date("2026-02-01T09:00:00Z");

describe("getReviewProgress", () => {
  it.each<[ReviewProgress, string, ReviewerReview[] | undefined]>([
    [
      "decided",
      "they decided, under another login",
      [{ id: 42, login: "renamed", endedAt: at }],
    ],
    [
      "started",
      "they only commented",
      [{ id: 42, login: "jane", submittedAt: at }],
    ],
    ["none", "someone else decided", [{ id: 43, login: "bob", endedAt: at }]],
    ["none", "nobody reviewed", []],
    ["none", "the document predates it", undefined],
  ])("is %s when %s", (progress, _, reviewed) => {
    expect(
      getReviewProgress(
        {
          reviews: {
            teamReviewRequested: [],
            reviewRequested: [],
            approved: [],
            changesRequested: [],
            dismissed: [],
            commented: [],
            reviewed,
          },
        },
        42,
      ),
    ).toBe(progress);
  });
});
