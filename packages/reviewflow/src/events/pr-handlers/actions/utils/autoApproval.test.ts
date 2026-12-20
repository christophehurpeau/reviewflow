import { describe, expect, test } from "vitest";
import {
  createAwaitingHumanReviewBody,
  decideBotReview,
  getAwaitingHumanReviewReason,
  isAwaitingHumanReviewBody,
} from "./autoApproval.ts";

const rule = {
  labelNames: ["risk: low"],
  repositories: [{ id: 1, name: "aquastats" }],
};
const devs = [{ id: 10, name: "devs" }];
const autoApproveLabelName = ":white_check_mark: bot approval";

describe("getAwaitingHumanReviewReason", () => {
  const params = {
    approveOnLabelRules: [rule],
    autoApproveLabelName,
    botPullRequestIneligibilityReason: "bot reason",
    commitAuthorsTeamsIneligibilityReason: "teams reason",
  };

  test("holds while an approveOnLabel label is on the pull request", () => {
    expect(
      getAwaitingHumanReviewReason({ ...params, labelNames: ["risk: low"] }),
    ).toBe(null);
  });

  test("names the approveOnLabel label once removed", () => {
    expect(getAwaitingHumanReviewReason({ ...params, labelNames: [] })).toBe(
      "the `risk: low` label was removed",
    );
  });

  test("names the auto-approve label without rules for the repository", () => {
    expect(
      getAwaitingHumanReviewReason({
        ...params,
        approveOnLabelRules: [],
        labelNames: ["risk: low"],
      }),
    ).toBe("the `:white_check_mark: bot approval` label was removed");
  });

  test("names the labels of every rule once all removed", () => {
    expect(
      getAwaitingHumanReviewReason({
        ...params,
        approveOnLabelRules: [
          rule,
          { ...rule, labelNames: ["risk: low", "risk: none"] },
        ],
        labelNames: [],
      }),
    ).toBe("the `risk: low` or `risk: none` label was removed");
  });

  test("holds under a label of a rule without teams, whatever the other rules", () => {
    expect(
      getAwaitingHumanReviewReason({
        ...params,
        approveOnLabelRules: [
          { ...rule, commitAuthorsTeams: devs },
          { ...rule, labelNames: ["risk: none"] },
        ],
        labelNames: ["risk: low", "risk: none"],
      }),
    ).toBe(null);
  });

  test.each([null, "bot reason"])(
    "gives the bot pull request reason %s under the auto-approve label",
    (reason) => {
      expect(
        getAwaitingHumanReviewReason({
          ...params,
          approveOnLabelRules: [],
          labelNames: [autoApproveLabelName],
          botPullRequestIneligibilityReason: reason,
        }),
      ).toBe(reason);
    },
  );

  test("prefers the autoApproveLabel option reason to the bot pull request one", () => {
    expect(
      getAwaitingHumanReviewReason({
        ...params,
        approveOnLabelRules: [],
        labelNames: [autoApproveLabelName],
        autoApproveLabelIneligibilityReason: null,
      }),
    ).toBe(null);
  });

  test.each([null, "teams reason"])(
    "gives the commitAuthorsTeams reason %s under an approveOnLabel label",
    (reason) => {
      expect(
        getAwaitingHumanReviewReason({
          ...params,
          approveOnLabelRules: [{ ...rule, commitAuthorsTeams: devs }],
          labelNames: ["risk: low", autoApproveLabelName],
          commitAuthorsTeamsIneligibilityReason: reason,
        }),
      ).toBe(reason);
    },
  );
});

describe("decideBotReview", () => {
  test("approves a pull request it never reviewed only when allowed to start", () => {
    const params = {
      botState: undefined,
      hasHumanApproval: false,
      awaitingHumanReviewReason: null,
    };
    expect(decideBotReview({ ...params, canStartApproving: true })).toBe(
      "APPROVE",
    );
    expect(decideBotReview({ ...params, canStartApproving: false })).toBe(null);
  });

  test("never requests changes on a pull request it never reviewed", () => {
    expect(
      decideBotReview({
        botState: undefined,
        canStartApproving: true,
        hasHumanApproval: false,
        awaitingHumanReviewReason: "the `risk: low` label was removed",
      }),
    ).toBe(null);
  });

  test("requests changes when its approval no longer holds", () => {
    for (const botState of ["APPROVED", "DISMISSED"] as const) {
      expect(
        decideBotReview({
          botState,
          canStartApproving: false,
          hasHumanApproval: false,
          awaitingHumanReviewReason: "commits not made by a bot were pushed",
        }),
      ).toBe("REQUEST_CHANGES");
    }
  });

  test("does not request changes twice", () => {
    expect(
      decideBotReview({
        botState: "CHANGES_REQUESTED",
        canStartApproving: false,
        hasHumanApproval: false,
        awaitingHumanReviewReason: "the `risk: low` label was removed",
      }),
    ).toBe(null);
  });

  test("dismisses its own review rather than approve once a human approves", () => {
    for (const botState of ["CHANGES_REQUESTED", "APPROVED"] as const) {
      expect(
        decideBotReview({
          botState,
          canStartApproving: false,
          hasHumanApproval: true,
          awaitingHumanReviewReason: "the `risk: low` label was removed",
        }),
      ).toBe("DISMISS");
    }
  });

  test("leaves a human approval alone once its own review is dismissed", () => {
    expect(
      decideBotReview({
        botState: "DISMISSED",
        canStartApproving: false,
        hasHumanApproval: true,
        awaitingHumanReviewReason: "the `risk: low` label was removed",
      }),
    ).toBe(null);
  });

  test("does not start approving on a human approval alone", () => {
    expect(
      decideBotReview({
        botState: undefined,
        canStartApproving: true,
        hasHumanApproval: true,
        awaitingHumanReviewReason: "commits not made by a member were pushed",
      }),
    ).toBe(null);
  });

  test("approves again once its reason holds again", () => {
    for (const botState of ["CHANGES_REQUESTED", "DISMISSED"] as const) {
      expect(
        decideBotReview({
          botState,
          canStartApproving: false,
          hasHumanApproval: false,
          awaitingHumanReviewReason: null,
        }),
      ).toBe("APPROVE");
    }
  });

  test("does not approve twice", () => {
    expect(
      decideBotReview({
        botState: "APPROVED",
        canStartApproving: false,
        hasHumanApproval: true,
        awaitingHumanReviewReason: null,
      }),
    ).toBe(null);
  });
});

describe("isAwaitingHumanReviewBody", () => {
  test("recognizes the body of its request for a human review", () => {
    expect(
      isAwaitingHumanReviewBody(
        createAwaitingHumanReviewBody("the `risk: low` label was removed"),
      ),
    ).toBe(true);
  });

  test("ignores an approval without body", () => {
    expect(isAwaitingHumanReviewBody(null)).toBe(false);
    expect(isAwaitingHumanReviewBody("")).toBe(false);
  });
});
