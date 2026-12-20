import { describe, expect, test, vi } from "vitest";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  getRestrictedReviewersToRequest,
} from "./restrictedApprobation.ts";

const chris = { id: 302_891, login: "christophehurpeau" };
const other = { id: 2, login: "other" };
const third = { id: 3, login: "third" };
const renovateId = 29_139_614;
const reviewflowBotId = 1;

describe("checkIsMissingRestrictedApprobation", () => {
  test("is not missing when the bot's approval on the auto-approve label holds for the head", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approverIds: [reviewflowBotId],
        isAutoApprovedForHead: true,
      }),
    ).toBe(false);
  });

  test("is not missing when restrictAutoMergeTo is not configured", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: undefined,
        authorId: renovateId,
        approverIds: [],
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is missing when only other accounts approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approverIds: [reviewflowBotId],
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is missing when there is no approval", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approverIds: [],
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is not missing when a restricted account approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris, other],
        authorId: renovateId,
        approverIds: [reviewflowBotId, chris.id],
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is still missing when an account took the login of a restricted one", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approverIds: [99],
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is not missing when the author is a restricted account", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: chris.id,
        approverIds: [],
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });
});

describe("getRestrictedReviewersToRequest", () => {
  test("requests nothing when restrictAutoMergeTo is not configured", () => {
    expect(
      getRestrictedReviewersToRequest({
        restrictAutoMergeTo: undefined,
        authorId: renovateId,
        requestedReviewerIds: [],
      }),
    ).toEqual([]);
  });

  test("requests the restricted accounts", () => {
    expect(
      getRestrictedReviewersToRequest({
        restrictAutoMergeTo: [chris, other],
        authorId: renovateId,
        requestedReviewerIds: [],
      }),
    ).toEqual([chris, other]);
  });

  test("does not request the author nor an already requested reviewer", () => {
    expect(
      getRestrictedReviewersToRequest({
        restrictAutoMergeTo: [chris, other, third],
        authorId: chris.id,
        requestedReviewerIds: [other.id],
      }),
    ).toEqual([third]);
  });
});

describe("checkIsAutoApprovedForHead", () => {
  vi.stubEnv("REVIEWFLOW_NAME", "reviewflow");
  const options = {
    hasAutoApproveLabelConfig: true,
    hasAutoApproveLabel: true,
    isTargetingDefaultBranch: true,
    autoApprovedHeadSha: "abc",
    headSha: "abc",
    approvedLogins: ["reviewflow[bot]"],
  };

  test("holds when the bot approved the head commit it checked", () => {
    expect(checkIsAutoApprovedForHead(options)).toBe(true);
  });

  test("does not hold once the head moved past the checked commit", () => {
    expect(checkIsAutoApprovedForHead({ ...options, headSha: "def" })).toBe(
      false,
    );
  });

  test("does not hold without the bot's approval", () => {
    expect(
      checkIsAutoApprovedForHead({ ...options, approvedLogins: ["other"] }),
    ).toBe(false);
  });

  test("does not hold once the label is removed", () => {
    expect(
      checkIsAutoApprovedForHead({ ...options, hasAutoApproveLabel: false }),
    ).toBe(false);
  });

  test("does not hold once the pull request targets another branch", () => {
    expect(
      checkIsAutoApprovedForHead({
        ...options,
        isTargetingDefaultBranch: false,
      }),
    ).toBe(false);
  });

  test("does not hold without the autoApproveLabel config", () => {
    expect(
      checkIsAutoApprovedForHead({
        ...options,
        hasAutoApproveLabelConfig: false,
      }),
    ).toBe(false);
  });
});
