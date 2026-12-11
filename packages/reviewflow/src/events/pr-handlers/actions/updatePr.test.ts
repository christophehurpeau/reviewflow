import { beforeEach, describe, expect, it, vi } from "vitest";
import { updatePrIfNeeded } from "./updatePr.ts";

const createReviewflowPr = (): any => ({
  account: { id: 1 },
  repo: { id: 2 },
  pr: { number: 30 },
});

const defaultOptions = {
  autoMerge: false,
  autoMergeWithSkipCi: false,
  deleteAfterMerge: true,
};

const commentBodyWithCommitNotes = `### Commits Notes:

Breaking Changes:
- drop node 20 (abc123)

### Options:
- [ ] <!-- reviewflow-autoMerge -->Automatically merge
- [x] <!-- reviewflow-autoMergeWithSkipCi -->Add \`[skip ci]\``;

describe("updatePrIfNeeded", () => {
  const partialUpdateMany = vi.fn();
  const partialUpdateOne = vi.fn();
  const pullsUpdate = vi.fn();
  const appContext = {
    mongoStores: { prs: { partialUpdateMany, partialUpdateOne } },
  } as any;
  const context = {
    octokit: { rest: { pulls: { update: pullsUpdate } } },
    repo: <T>(params: T) => params,
  } as any;

  const update = (
    changes: { title?: string; body?: string },
    { commentBody = "", reviewflowPr = createReviewflowPr() } = {},
  ) =>
    updatePrIfNeeded({
      appContext,
      pullRequest: { number: 30, title: "feat: a", body: "body" } as any,
      context,
      reviewflowPr,
      update: changes,
      commentBody,
      defaultOptions,
      coAuthors: [],
    });

  beforeEach(() => {
    partialUpdateMany.mockReset();
    partialUpdateOne.mockReset();
    pullsUpdate.mockReset();
    pullsUpdate.mockResolvedValue({
      data: { updated_at: "2026-10-18T10:05:00Z" },
    });
  });

  it("dates a body rewrite with the time github recorded it", async () => {
    await update({ body: "new body" });

    expect(pullsUpdate).toHaveBeenCalledWith({
      pull_number: 30,
      body: "new body",
    });
    expect(partialUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({ "pr.number": 30 }),
      {
        $set: {
          "flowDates.lastBodyEditedAt": new Date("2026-10-18T10:05:00Z"),
        },
      },
    );
  });

  it("does not date a title-only rewrite", async () => {
    await update({ title: "feat: b", body: "body" });

    expect(pullsUpdate).toHaveBeenCalledWith({
      pull_number: 30,
      title: "feat: b",
    });
    expect(partialUpdateMany).not.toHaveBeenCalled();
  });

  it("dates nothing when github refused the rewrite", async () => {
    pullsUpdate.mockRejectedValue(new Error("Forbidden"));

    await expect(update({ body: "new body" })).rejects.toThrow("Forbidden");
    expect(partialUpdateMany).not.toHaveBeenCalled();
  });

  it("stores the commit message expected with the new title", async () => {
    const reviewflowPr = createReviewflowPr();

    await update({ title: "feat: b" }, { reviewflowPr });

    expect(partialUpdateOne).toHaveBeenCalledWith(reviewflowPr, {
      $set: {
        autoMergeCommitMessage: { title: "feat: b (#30)", body: "" },
      },
    });
    expect(reviewflowPr.autoMergeCommitMessage).toEqual({
      title: "feat: b (#30)",
      body: "",
    });
  });

  it("stores the commit notes and the skip ci option of the comment body", async () => {
    await update({}, { commentBody: commentBodyWithCommitNotes });

    expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        autoMergeCommitMessage: {
          title: "feat: a [skip ci] (#30)",
          body: "BREAKING CHANGE: drop node 20 ",
        },
      },
    });
  });

  it("does not store the commit message again when it did not change", async () => {
    const reviewflowPr = createReviewflowPr();
    reviewflowPr.autoMergeCommitMessage = { title: "feat: a (#30)", body: "" };

    await update({}, { reviewflowPr });

    expect(partialUpdateOne).not.toHaveBeenCalled();
  });
});
