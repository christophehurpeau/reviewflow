import { describe, expect, it } from "vitest";
import type { ReviewflowPr } from "../mongo.ts";
import { hasPostedDeclineReason } from "./hasPostedDeclineReason.ts";

const buildPr = (
  requestedAt: Date | undefined,
  reviewDeclines: ReviewflowPr["reviewDeclines"],
): Pick<ReviewflowPr, "reviewDeclines" | "reviews"> => ({
  reviews: {
    reviewRequested: [{ id: 42, login: "jane", requestedAt }],
    teamReviewRequested: [],
    approved: [],
    changesRequested: [],
    dismissed: [],
    commented: [],
  },
  reviewDeclines,
});

const monday = new Date("2026-12-07");
const tuesday = new Date("2026-12-08");

describe("hasPostedDeclineReason", () => {
  it.each([
    ["posted since the request", monday, { 42: tuesday }, true],
    ["posted for an unknown request date", undefined, { 42: tuesday }, true],
    ["posted for an earlier request", tuesday, { 42: monday }, false],
    ["posted by someone else", monday, { 7: tuesday }, false],
    ["never posted", monday, undefined, false],
  ])("tells a reason %s", (_name, requestedAt, reviewDeclines, expected) => {
    expect(
      hasPostedDeclineReason(buildPr(requestedAt, reviewDeclines), 42),
    ).toBe(expected);
  });
});
