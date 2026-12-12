import { describe, expect, test, vi } from "vitest";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  getRestrictedReviewersToRequest,
} from "./restrictedApprobation.ts";

describe("checkIsMissingRestrictedApprobation", () => {
  test("is not missing when the bot's approval on the auto-approve label holds for the head", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: ["christophehurpeau"],
        authorLogin: "renovate[bot]",
        approvedLogins: ["reviewflow[bot]"],
        isAutoApprovedForHead: true,
      }),
    ).toBe(false);
  });

  test("is not missing when restrictAutoMergeTo is not configured", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: undefined,
        authorLogin: "renovate[bot]",
        approvedLogins: [],
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is missing when only other logins approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: ["christophehurpeau"],
        authorLogin: "renovate[bot]",
        approvedLogins: ["reviewflow[bot]"],
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is missing when there is no approval", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: ["christophehurpeau"],
        authorLogin: "renovate[bot]",
        approvedLogins: [],
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is not missing when a restricted login approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: ["christophehurpeau", "other"],
        authorLogin: "renovate[bot]",
        approvedLogins: ["reviewflow[bot]", "christophehurpeau"],
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is not missing when the author is a restricted login", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: ["christophehurpeau"],
        authorLogin: "christophehurpeau",
        approvedLogins: [],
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
        authorLogin: "renovate[bot]",
        requestedReviewerLogins: [],
      }),
    ).toEqual([]);
  });

  test("requests the restricted logins", () => {
    expect(
      getRestrictedReviewersToRequest({
        restrictAutoMergeTo: ["christophehurpeau", "other"],
        authorLogin: "renovate[bot]",
        requestedReviewerLogins: [],
      }),
    ).toEqual(["christophehurpeau", "other"]);
  });

  test("does not request the author nor an already requested reviewer", () => {
    expect(
      getRestrictedReviewersToRequest({
        restrictAutoMergeTo: ["christophehurpeau", "other", "third"],
        authorLogin: "christophehurpeau",
        requestedReviewerLogins: ["other"],
      }),
    ).toEqual(["third"]);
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
