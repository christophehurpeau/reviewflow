import { describe, expect, test } from "vitest";
import {
  createAwaitingHumanReviewBody,
  decideBotReview,
  getAwaitingHumanReviewReason,
  isAwaitingHumanReviewBody,
} from "./autoApproval.ts";

const approveOnLabel = {
  labelNames: ["risk: low"],
  repositoryNames: ["aquastats"],
};
const autoApproveLabelName = ":white_check_mark: bot approval";

describe("getAwaitingHumanReviewReason", () => {
  test("holds while an approveOnLabel label is on the pull request", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel,
        repositoryName: "aquastats",
        labelNames: ["risk: low"],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe(null);
  });

  test("names the approveOnLabel label once removed", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel,
        repositoryName: "aquastats",
        labelNames: [],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe("the `risk: low` label was removed");
  });

  test("ignores approveOnLabel on another repository", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel,
        repositoryName: "elax-dagster",
        labelNames: ["risk: low"],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe("the `:white_check_mark: bot approval` label was removed");
  });

  test("holds while the auto-approve label is on a pull request made only of bot commits", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel: undefined,
        repositoryName: "repo",
        labelNames: [autoApproveLabelName],
        autoApproveLabelName,
        areCommitsAllMadeByBots: true,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe(null);
  });

  test("stops holding once a commit not made by a bot is pushed", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel: undefined,
        repositoryName: "repo",
        labelNames: [autoApproveLabelName],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe("commits not made by a bot were pushed");
  });

  test("holds while an approveOnLabel label is on a pull request made only of commits of its team", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel: { ...approveOnLabel, commitAuthorsTeams: ["devs"] },
        repositoryName: "aquastats",
        labelNames: ["risk: low"],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: true,
      }),
    ).toBe(null);
  });

  test("stops holding once a commit not made by a member of the approveOnLabel team is pushed", () => {
    expect(
      getAwaitingHumanReviewReason({
        approveOnLabel: { ...approveOnLabel, commitAuthorsTeams: ["devs"] },
        repositoryName: "aquastats",
        labelNames: ["risk: low"],
        autoApproveLabelName,
        areCommitsAllMadeByBots: false,
        areCommitsAllMadeByCommitAuthorsTeams: false,
      }),
    ).toBe("commits not made by a member of the `devs` team were pushed");
  });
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

  test("approves again once a human approves", () => {
    expect(
      decideBotReview({
        botState: "CHANGES_REQUESTED",
        canStartApproving: false,
        hasHumanApproval: true,
        awaitingHumanReviewReason: "the `risk: low` label was removed",
      }),
    ).toBe("APPROVE");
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
