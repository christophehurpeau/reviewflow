import { describe, expect, it, vi } from "vitest";
import type { PullRequestEdit } from "@reviewflow/sdk";
import type {
  ApprovalAutoMergeParams,
  AutoMergeOfferParams,
} from "./auto-merge-offer.ts";
import {
  approvalAutoMergeCommitMessage,
  autoMergeOffer,
  enableAutoMergeBeforeApproval,
  mergeCommitMessage,
} from "./auto-merge-offer.ts";

const label = ":vertical_traffic_light: automerge";

const commitMessage = { title: "chore(deps): update vitest (#12)", body: "" };

const sha = "a".repeat(40);

const expectedTitleMessage = { title: "feat: add a thing (#12)", body: "" };

const blocked: AutoMergeOfferParams["pullRequest"] = {
  autoMerge: null,
  labels: [],
  mergeMethods: ["squash", "merge"],
  mergeState: "blocked",
  number: 12,
  title: "feat: add a thing",
  viewerCanEnableAutoMerge: true,
  viewerCanDisableAutoMerge: false,
};

const offer = (
  overrides: Partial<AutoMergeOfferParams> = {},
): ReturnType<typeof autoMergeOffer> =>
  autoMergeOffer({
    pullRequest: blocked,
    blockReason: "Blocked: an approving review is required.",
    reviewflowPr: {
      automergeLabel: label,
      skipCiLabel: null,
      autoMergeCommitMessage: null,
    },
    reviewflowReading: false,
    ...overrides,
  });

describe("autoMergeOffer", () => {
  it("offers GitHub's auto-merge in the viewer's name with the title reviewflow expects before its bot wrote the message", () => {
    expect(offer()).toEqual({
      kind: "available",
      via: {
        kind: "githubWithCommitMessage",
        commitMessage: expectedTitleMessage,
        skipCi: null,
      },
    });
  });

  it("asks GitHub without a message when reviewflow does not follow the pull request", () => {
    expect(offer({ reviewflowPr: null })).toEqual({
      kind: "available",
      via: { kind: "github" },
    });
  });

  it("asks GitHub with the title reviewflow expects even when the account has no automerge label", () => {
    expect(
      offer({
        reviewflowPr: {
          automergeLabel: null,
          skipCiLabel: null,
          autoMergeCommitMessage: null,
        },
      }),
    ).toEqual({
      kind: "available",
      via: {
        kind: "githubWithCommitMessage",
        commitMessage: expectedTitleMessage,
        skipCi: null,
      },
    });
  });

  it("offers GitHub's auto-merge in the viewer's name with reviewflow's commit message when reviewflow wrote it", () => {
    const via = {
      kind: "githubWithCommitMessage",
      commitMessage,
      skipCi: null,
    };
    expect(
      offer({
        reviewflowPr: {
          automergeLabel: label,
          skipCiLabel: null,
          autoMergeCommitMessage: commitMessage,
        },
      }),
    ).toEqual({ kind: "available", via });
    expect(
      offer({
        reviewflowPr: {
          automergeLabel: null,
          skipCiLabel: null,
          autoMergeCommitMessage: commitMessage,
        },
      }),
    ).toEqual({ kind: "available", via });
  });

  describe("with a skip-ci label in the account", () => {
    const skipCiLabel = ":vertical_traffic_light: skip-ci";
    const reviewflowPr = {
      automergeLabel: label,
      skipCiLabel,
      autoMergeCommitMessage: { ...commitMessage, body: "BREAKING CHANGE: x" },
    };
    const skipCiMessage = {
      title: "chore(deps): update vitest [skip ci] (#12)",
      body: "BREAKING CHANGE: x",
    };

    it("offers [skip ci] in the message, with the label to add", () => {
      expect(offer({ reviewflowPr })).toEqual({
        kind: "available",
        via: {
          kind: "githubWithCommitMessage",
          commitMessage: reviewflowPr.autoMergeCommitMessage,
          skipCi: {
            kind: "available",
            label: skipCiLabel,
            commitMessage: skipCiMessage,
          },
        },
      });
    });

    it("sends [skip ci] only once the label is there, before and after the bot wrote it in the message", () => {
      const pullRequest = {
        ...blocked,
        labels: [{ name: skipCiLabel, color: "a5d6ff", description: null }],
      };
      for (const autoMergeCommitMessage of [
        reviewflowPr.autoMergeCommitMessage,
        skipCiMessage,
      ]) {
        expect(
          offer({
            pullRequest,
            reviewflowPr: { ...reviewflowPr, autoMergeCommitMessage },
          }),
        ).toEqual({
          kind: "available",
          via: {
            kind: "githubWithCommitMessage",
            commitMessage: skipCiMessage,
            skipCi: { kind: "on" },
          },
        });
      }
    });
  });

  it("asks GitHub without a message when the repository does not squash, the only merge taking one", () => {
    expect(
      offer({
        pullRequest: { ...blocked, mergeMethods: ["merge", "rebase"] },
        reviewflowPr: {
          automergeLabel: label,
          skipCiLabel: null,
          autoMergeCommitMessage: commitMessage,
        },
      }),
    ).toEqual({ kind: "available", via: { kind: "github" } });
  });

  it("waits for reviewflow while it is read, rather than picking GitHub's", () => {
    expect(offer({ reviewflowPr: null, reviewflowReading: true })).toEqual({
      kind: "unavailable",
      reason: "Reading reviewflow…",
    });
  });

  it("offers nothing once the pull request can be merged: the merge button is back", () => {
    expect(
      offer({
        pullRequest: { ...blocked, mergeState: "clean" },
        blockReason: null,
      }),
    ).toEqual({ kind: "none" });
  });

  it("offers nothing on a conflict, a draft, or when GitHub refuses the viewer", () => {
    expect(offer({ pullRequest: { ...blocked, mergeState: "dirty" } })).toEqual(
      { kind: "none" },
    );
    expect(offer({ pullRequest: { ...blocked, mergeState: "draft" } })).toEqual(
      { kind: "none" },
    );
    expect(
      offer({ pullRequest: { ...blocked, viewerCanEnableAutoMerge: false } }),
    ).toEqual({ kind: "none" });
  });

  it("says reviewflow was asked while its label waits for GitHub's auto-merge, and lets the viewer take it over in their name", () => {
    const labelled = {
      ...blocked,
      labels: [{ name: label, color: "", description: null }],
    };
    expect(offer({ pullRequest: labelled })).toEqual({
      kind: "requested",
      label,
      via: {
        kind: "githubWithCommitMessage",
        commitMessage: expectedTitleMessage,
        skipCi: null,
      },
    });
    expect(
      offer({
        pullRequest: { ...labelled, viewerCanEnableAutoMerge: false },
      }),
    ).toEqual({ kind: "requested", label, via: null });
    expect(
      offer({ pullRequest: { ...labelled, mergeState: "clean" } }),
    ).toEqual({ kind: "requested", label, via: null });
  });

  it("shows the auto-merge set, cancelled the way it was asked for", () => {
    const autoMerge = {
      method: "squash" as const,
      enabledBy: "reviewflow[bot]",
      enabledAt: null,
    };
    expect(
      offer({
        pullRequest: {
          ...blocked,
          autoMerge,
          labels: [{ name: label, color: "", description: null }],
          viewerCanDisableAutoMerge: true,
        },
      }),
    ).toEqual({
      kind: "enabled",
      autoMerge,
      cancelVia: { kind: "reviewflow", label },
    });
    expect(
      offer({
        pullRequest: { ...blocked, autoMerge, viewerCanDisableAutoMerge: true },
      }),
    ).toEqual({ kind: "enabled", autoMerge, cancelVia: { kind: "github" } });
    expect(offer({ pullRequest: { ...blocked, autoMerge } })).toEqual({
      kind: "enabled",
      autoMerge,
      cancelVia: null,
    });
  });
});

const botPullRequest: ApprovalAutoMergeParams["pullRequest"] = {
  autoMerge: null,
  labels: [{ name: label, color: "", description: null }],
  mergeMethods: ["squash"],
  number: 12,
  title: "chore(deps): update vitest",
  viewerCanEnableAutoMerge: true,
};

const botReviewflowPr: NonNullable<ApprovalAutoMergeParams["reviewflowPr"]> = {
  approvalReleasesAutoMerge: true,
  author: "renovate[bot]",
  automergeLabel: label,
  autoMergeCommitMessage: commitMessage,
};

const botPr: ApprovalAutoMergeParams = {
  pullRequest: botPullRequest,
  reviewflowPr: botReviewflowPr,
};

describe("approvalAutoMergeCommitMessage", () => {
  it("enables auto-merge before approving a bot's pull request waiting on reviewflow's label", () => {
    expect(approvalAutoMergeCommitMessage(botPr)).toEqual(commitMessage);
  });

  it.each([false, null])(
    "enables nothing when the account waits for someone else's approval (%s)",
    (approvalReleasesAutoMerge) => {
      expect(
        approvalAutoMergeCommitMessage({
          ...botPr,
          reviewflowPr: { ...botReviewflowPr, approvalReleasesAutoMerge },
        }),
      ).toBeNull();
    },
  );

  it("uses the title reviewflow expects before its bot wrote the message", () => {
    expect(
      approvalAutoMergeCommitMessage({
        ...botPr,
        reviewflowPr: { ...botReviewflowPr, autoMergeCommitMessage: null },
      }),
    ).toEqual({ title: "chore(deps): update vitest (#12)", body: "" });
  });

  it.each(["christophehurpeau", "release-bot"])(
    "leaves a request of %s to them",
    (author) => {
      expect(
        approvalAutoMergeCommitMessage({
          ...botPr,
          reviewflowPr: { ...botReviewflowPr, author },
        }),
      ).toBeNull();
    },
  );

  it("enables nothing without the label, with an auto-merge already set, or what it needs", () => {
    const pullRequest = botPullRequest;
    const reviewflowPr = botReviewflowPr;
    for (const params of [
      { ...botPr, reviewflowPr: null },
      { ...botPr, pullRequest: { ...pullRequest, labels: [] } },
      {
        ...botPr,
        pullRequest: {
          ...pullRequest,
          autoMerge: {
            method: "squash" as const,
            enabledBy: "alice",
            enabledAt: null,
          },
        },
      },
      {
        ...botPr,
        pullRequest: { ...pullRequest, viewerCanEnableAutoMerge: false },
      },
      {
        ...botPr,
        pullRequest: { ...pullRequest, mergeMethods: ["merge" as const] },
      },
      { ...botPr, reviewflowPr: { ...reviewflowPr, author: null } },
    ]) {
      expect(approvalAutoMergeCommitMessage(params)).toBeNull();
    }
  });
});

describe("enableAutoMergeBeforeApproval", () => {
  it("enables a squash auto-merge with the message, on the approved head", async () => {
    const onEdit = vi.fn<(edit: PullRequestEdit) => Promise<void>>(() =>
      Promise.resolve(),
    );

    await enableAutoMergeBeforeApproval({
      commitMessage,
      expectedHeadSha: sha,
      onEdit,
    });

    expect(onEdit).toHaveBeenCalledWith({
      kind: "enableAutoMerge",
      method: "squash",
      expectedHeadSha: sha,
      commitMessage,
    });
  });

  it("lets the approval go alone on a pull request GitHub can already merge", async () => {
    const onEdit = vi.fn(() =>
      Promise.reject(
        new Error("GitHub refused auto-merge: Pull request is in clean status"),
      ),
    );

    await expect(
      enableAutoMergeBeforeApproval({
        commitMessage,
        expectedHeadSha: sha,
        onEdit,
      }),
    ).resolves.toBeUndefined();
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("stops the approval on any other refusal, saying so", async () => {
    const onEdit = vi.fn(() =>
      Promise.reject(new Error("GitHub refused auto-merge: Head sha changed")),
    );

    await expect(
      enableAutoMergeBeforeApproval({
        commitMessage,
        expectedHeadSha: sha,
        onEdit,
      }),
    ).rejects.toThrow(
      "Auto-merge could not be enabled in your name, so the approval was not sent: GitHub refused auto-merge: Head sha changed",
    );
  });
});

describe("mergeCommitMessage", () => {
  const githubMessages = {
    squash: { title: "feat: add a thing (#12)", body: "* one commit" },
    merge: { title: "Merge pull request #12", body: "feat: add a thing" },
  };
  const pullRequest = { ...blocked, mergeCommitMessages: githubMessages };
  const reviewflowPr = {
    autoMergeCommitMessage: commitMessage,
    skipCiLabel: null,
  };

  it("takes reviewflow's message for a squash", () => {
    expect(mergeCommitMessage(pullRequest, reviewflowPr, "squash")).toEqual(
      commitMessage,
    );
  });

  it("takes GitHub's default one without reviewflow", () => {
    expect(mergeCommitMessage(pullRequest, null, "squash")).toEqual(
      githubMessages.squash,
    );
  });

  it("leaves a merge commit to GitHub", () => {
    expect(mergeCommitMessage(pullRequest, reviewflowPr, "merge")).toEqual(
      githubMessages.merge,
    );
  });

  it("writes none for a rebase", () => {
    expect(mergeCommitMessage(pullRequest, reviewflowPr, "rebase")).toBeNull();
  });
});
