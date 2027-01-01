import { describe, expect, it } from "vitest";
import * as fixtures from "../stories/fixtures.ts";
import type { MergeStep, MergeStepParams } from "./merge-step.ts";
import { mergeStep } from "./merge-step.ts";

const automergeLabel = {
  name: "automerge",
  color: "0e8a16",
  description: null,
};
const skipCiLabel = { name: "skip-ci", color: "0e8a16", description: null };
const commitMessage = {
  title: "feat: cache the cart totals (#482)",
  body: "Co-authored-by: Grace",
};

interface StepOptions {
  pullRequest?: Partial<MergeStepParams["pullRequest"]>;
  /** null: reviewflow does not follow the pull request */
  reviewflowPr?: Partial<NonNullable<MergeStepParams["reviewflowPr"]>> | null;
  shownHeadSha?: string;
}

const step = ({
  pullRequest,
  reviewflowPr,
  shownHeadSha = fixtures.headSha,
}: StepOptions = {}): MergeStep =>
  mergeStep({
    pullRequest: {
      ...fixtures.detail.pullRequest,
      reviewDecision: "approved",
      ...pullRequest,
    },
    reviewflowPr:
      reviewflowPr === null
        ? null
        : {
            ...fixtures.reviewflowPr,
            requestedReviewers: [],
            automergeLabel: automergeLabel.name,
            autoMergeCommitMessage: commitMessage,
            ...reviewflowPr,
          },
    shownHeadSha,
  });

describe("mergeStep", () => {
  it("merges with the commit reviewflow expects, whatever the default method", () => {
    expect(
      step({ pullRequest: { mergeMethods: ["merge", "squash"] } }),
    ).toEqual({
      kind: "merge",
      edit: {
        kind: "merge",
        method: "squash",
        expectedHeadSha: fixtures.headSha,
        commitMessage,
      },
      commitTitle: commitMessage.title,
      note: null,
    });
  });

  it("keeps [skip ci] in the commit once the pull request asks for it", () => {
    expect(
      step({
        pullRequest: { labels: [skipCiLabel] },
        reviewflowPr: { skipCiLabel: skipCiLabel.name },
      }),
    ).toMatchObject({
      commitTitle: "feat: cache the cart totals [skip ci] (#482)",
    });
  });

  it("merges with GitHub's commit when reviewflow cannot squash", () => {
    expect(step({ pullRequest: { mergeMethods: ["merge"] } })).toMatchObject({
      edit: {
        method: "merge",
        commitMessage: { title: "Merge pull request #482" },
      },
      commitTitle: "Merge pull request #482",
    });
  });

  it("names no commit for a rebase, which writes none", () => {
    const rebase = step({ pullRequest: { mergeMethods: ["rebase"] } });

    expect(rebase).toMatchObject({ commitTitle: null });
    expect(rebase).not.toHaveProperty("edit.commitMessage");
  });

  it("says the checks that are not required fail, and still merges", () => {
    expect(step({ pullRequest: { mergeState: "unstable" } })).toMatchObject({
      kind: "merge",
      note: "Some checks that are not required are failing.",
    });
  });

  it("enables auto-merge with the same commit while checks are missing", () => {
    expect(step({ pullRequest: { mergeState: "blocked" } })).toEqual({
      kind: "enableAutoMerge",
      edit: {
        kind: "enableAutoMerge",
        method: "squash",
        expectedHeadSha: fixtures.headSha,
        commitMessage,
      },
      commitTitle: commitMessage.title,
      note: "Blocked: 1 check failing: e2e / checkout.",
    });
  });

  it("asks to read again while GitHub computes the mergeability", () => {
    expect(step({ pullRequest: { mergeState: "unknown" } }).kind).toBe(
      "computing",
    );
  });

  it.each<[string, StepOptions, string]>([
    [
      "closed",
      { pullRequest: { state: "closed" } },
      "This pull request is closed.",
    ],
    [
      "merged",
      { pullRequest: { state: "merged" } },
      "This pull request is already merged.",
    ],
    [
      "a draft",
      { pullRequest: { state: "draft" } },
      "A draft cannot be merged.",
    ],
    [
      "pushed to since",
      { shownHeadSha: fixtures.baseSha },
      "New commits were pushed since this page was opened.",
    ],
    [
      "in conflict",
      { pullRequest: { mergeState: "dirty" } },
      "The branch has conflicts that must be resolved.",
    ],
    [
      "set to auto-merge",
      {
        pullRequest: {
          mergeState: "blocked",
          autoMerge: { enabledBy: "ada", method: "squash", enabledAt: null },
        },
      },
      "Auto-merge is already enabled by @ada.",
    ],
    [
      "labeled automerge",
      { pullRequest: { labels: [automergeLabel] } },
      "Auto-merge by reviewflow is already requested.",
    ],
    [
      "one the viewer cannot edit",
      { pullRequest: { viewerCanUpdate: false } },
      "You do not have permission to merge this pull request.",
    ],
    [
      "requested changes on, though no protection requires reviews",
      {
        pullRequest: { reviewDecision: null },
        reviewflowPr: { changesRequestedBy: ["grace", "linus"] },
      },
      "Changes requested by @grace, @linus.",
    ],
    [
      "requested changes on, when reviewflow does not follow it",
      {
        pullRequest: {
          mergeState: "blocked",
          reviewDecision: "changesRequested",
        },
        reviewflowPr: null,
      },
      "Changes are requested.",
    ],
    [
      "blocked where auto-merge is not allowed",
      {
        pullRequest: { mergeState: "blocked", viewerCanEnableAutoMerge: false },
      },
      "Blocked: 1 check failing: e2e / checkout.",
    ],
    [
      "in a repository without merge method",
      { pullRequest: { mergeMethods: [] } },
      "The repository allows no merge method.",
    ],
  ])("refuses a pull request %s", (_, options, reason) => {
    expect(step(options)).toEqual({ kind: "refused", reason });
  });
});
