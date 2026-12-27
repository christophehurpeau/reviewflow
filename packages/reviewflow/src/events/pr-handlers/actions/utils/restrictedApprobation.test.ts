import { describe, expect, test, vi } from "vitest";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  getRestrictedReviewersToRequest,
  hashAutoApproveLabelOption,
  readAutoApprovedHeadSha,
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
        approvals: [{ userId: reviewflowBotId, at: undefined }],
        lastPushes: undefined,
        isAutoApprovedForHead: true,
      }),
    ).toBe(false);
  });

  test("is not missing when restrictAutoMergeTo is not configured", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: undefined,
        authorId: renovateId,
        approvals: [],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is missing when only other accounts approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approvals: [{ userId: reviewflowBotId, at: undefined }],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is missing when there is no approval", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approvals: [],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is not missing when a restricted account approved", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris, other],
        authorId: renovateId,
        approvals: [
          { userId: reviewflowBotId, at: undefined },
          { userId: chris.id, at: undefined },
        ],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });

  test("is still missing when an account took the login of a restricted one", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: renovateId,
        approvals: [{ userId: 99, at: undefined }],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(true);
  });

  test("is not missing when the author is a restricted account", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        restrictAutoMergeTo: [chris],
        authorId: chris.id,
        approvals: [],
        lastPushes: undefined,
        isAutoApprovedForHead: false,
      }),
    ).toBe(false);
  });
});

describe("an approbation given before a push", () => {
  const before = new Date("2026-12-01T10:00:00Z");
  const pushedAt = new Date("2026-12-01T11:00:00Z");
  const after = new Date("2026-12-01T12:00:00Z");
  const options = {
    restrictAutoMergeTo: [chris, third],
    authorId: renovateId,
    approvals: [{ userId: chris.id, at: before }],
    isAutoApprovedForHead: false,
  };

  test.each([
    ["ends with a push of someone else", other.id, true],
    ["ends with a push whose author is unknown", null, true],
    ["holds after a push of a restricted account", third.id, false],
  ])("%s", (_, userId, expected) => {
    expect(
      checkIsMissingRestrictedApprobation({
        ...options,
        lastPushes: [{ userId, at: pushedAt }],
      }),
    ).toBe(expected);
  });

  test("is replaced by an approval of the new code", () => {
    expect(
      checkIsMissingRestrictedApprobation({
        ...options,
        approvals: [{ userId: chris.id, at: after }],
        lastPushes: [{ userId: other.id, at: pushedAt }],
      }),
    ).toBe(false);
  });

  test("of a restricted author holds again once they pushed over it", () => {
    const authored = { ...options, authorId: chris.id, approvals: [] };
    const otherPush = { userId: other.id, at: pushedAt };
    expect(
      checkIsMissingRestrictedApprobation({
        ...authored,
        lastPushes: [otherPush],
      }),
    ).toBe(true);
    expect(
      checkIsMissingRestrictedApprobation({
        ...authored,
        lastPushes: [otherPush, { userId: chris.id, at: after }],
      }),
    ).toBe(false);
  });
});

describe("readAutoApprovedHeadSha", () => {
  const option = { authors: [other, chris], allowedFiles: ["package.json"] };
  const stored = {
    autoApprovedHeadSha: "abc",
    autoApprovedOption: hashAutoApproveLabelOption(option),
  };

  test("is read under the option it was checked under, whatever its order", () => {
    expect(
      readAutoApprovedHeadSha(stored, { ...option, authors: [chris, other] }),
    ).toBe("abc");
  });

  test.each([
    ["an author was removed", { ...option, authors: [chris] }],
    ["the files changed", { ...option, allowedFiles: ["yarn.lock"] }],
    ["the option was removed", undefined],
  ])("is none once %s", (_, changed) => {
    expect(readAutoApprovedHeadSha(stored, changed)).toBe(undefined);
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
