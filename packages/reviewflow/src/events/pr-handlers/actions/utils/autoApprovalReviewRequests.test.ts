import { describe, expect, test } from "vitest";
import {
  checkIsAutoApproveLabelAuthor,
  decideAutoApprovalReviewRequests,
} from "./autoApprovalReviewRequests.ts";

const chris = { id: 302_891, login: "christophehurpeau" };
const other = { id: 2, login: "other" };
const renovate = { id: 29_139_614, login: "renovate[bot]" };

const decide = (
  params: Partial<Parameters<typeof decideAutoApprovalReviewRequests>[0]>,
): ReturnType<typeof decideAutoApprovalReviewRequests> =>
  decideAutoApprovalReviewRequests({
    isAutoApprovedForHead: false,
    isAutoApprovalPending: false,
    checksState: "passed",
    reviewRequested: [],
    requestedReviewerIds: [],
    awaitedReviewers: [chris],
    approverIds: [],
    ...params,
  });

describe("checkIsAutoApproveLabelAuthor", () => {
  test("is true for an author of the option", () => {
    expect(
      checkIsAutoApproveLabelAuthor({ authors: [renovate] }, renovate.id),
    ).toBe(true);
  });

  test("is false for another author, or without the option", () => {
    expect(
      checkIsAutoApproveLabelAuthor({ authors: [renovate] }, other.id),
    ).toBe(false);
    expect(checkIsAutoApproveLabelAuthor(undefined, renovate.id)).toBe(false);
  });
});

describe("decideAutoApprovalReviewRequests", () => {
  test("asks nobody while the checks of the head are pending", () => {
    expect(decide({ checksState: "pending" })).toEqual({
      toRequest: [],
      toWithdraw: [],
    });
  });

  test("asks nobody before the checks of the head were read", () => {
    expect(decide({ checksState: undefined })).toEqual({
      toRequest: [],
      toWithdraw: [],
    });
  });

  test("asks nobody while the bot did not decide on the auto-approve label", () => {
    expect(decide({ isAutoApprovalPending: true })).toEqual({
      toRequest: [],
      toWithdraw: [],
    });
  });

  test("asks the awaited reviewers once the checks passed without the approval", () => {
    expect(decide({ checksState: "passed" })).toEqual({
      toRequest: [chris],
      toWithdraw: [],
    });
  });

  test("asks the awaited reviewers once the checks failed without the approval", () => {
    expect(decide({ checksState: "failed" })).toEqual({
      toRequest: [chris],
      toWithdraw: [],
    });
  });

  test("does not ask again a reviewer already requested or who approved", () => {
    expect(
      decide({
        awaitedReviewers: [chris, other],
        requestedReviewerIds: [chris.id],
        approverIds: [other.id],
      }),
    ).toEqual({ toRequest: [], toWithdraw: [] });
  });

  test("asks nobody while the approval holds, whatever the checks", () => {
    expect(
      decide({ isAutoApprovedForHead: true, checksState: "passed" }),
    ).toEqual({ toRequest: [], toWithdraw: [] });
  });

  test("withdraws the pending requests reviewflow made once the approval holds", () => {
    expect(
      decide({
        isAutoApprovedForHead: true,
        checksState: "pending",
        reviewRequested: [{ ...chris, isRequestedByThisBot: true }],
        requestedReviewerIds: [chris.id],
      }),
    ).toEqual({ toRequest: [], toWithdraw: [chris] });
  });

  test("keeps the requests a person made", () => {
    expect(
      decide({
        isAutoApprovedForHead: true,
        reviewRequested: [chris, { ...other, requestedAt: new Date() }],
        requestedReviewerIds: [chris.id, other.id],
      }),
    ).toEqual({ toRequest: [], toWithdraw: [] });
  });

  test("does not withdraw a request github no longer has", () => {
    expect(
      decide({
        isAutoApprovedForHead: true,
        reviewRequested: [{ ...chris, isRequestedByThisBot: true }],
        requestedReviewerIds: [],
      }),
    ).toEqual({ toRequest: [], toWithdraw: [] });
  });
});
