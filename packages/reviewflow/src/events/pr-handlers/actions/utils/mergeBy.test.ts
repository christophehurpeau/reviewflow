import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { RepoContext } from "../../../../context/repoContext.ts";
import {
  findLastHumanApprover,
  recordAutoMergeRequest,
  setAutoMergeRequestedBy,
} from "./mergeBy.ts";

const partialUpdateOne = vi.fn(() => Promise.resolve());
const appContext = { mongoStores: { prs: { partialUpdateOne } } };
const repoContext = {
  config: {},
  options: defaultAccountOptions,
  appContext,
} as unknown as RepoContext;

const human = { id: 1, login: "human", type: "User" };
const otherHuman = { id: 2, login: "other-human", type: "User" };
const reviewflowBot = { id: 3, login: "reviewflow[bot]", type: "Bot" };

const createReviewflowPr = (
  partial: Partial<ReviewflowPr> = {},
): ReviewflowPr =>
  ({
    reviews: { approved: [], reviewed: [] },
    ...partial,
  }) as unknown as ReviewflowPr;

describe("recordAutoMergeRequest", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("records a human sender", async (): Promise<void> => {
    const reviewflowPr = createReviewflowPr();

    await recordAutoMergeRequest({
      repoContext,
      reviewflowPr,
      sender: human,
      baseRef: "main",
    });

    expect(reviewflowPr.autoMergeRequestedBy).toEqual({
      id: 1,
      login: "human",
      baseRef: "main",
    });
    expect(partialUpdateOne).toHaveBeenCalledWith(reviewflowPr, {
      $set: {
        autoMergeRequestedBy: { id: 1, login: "human", baseRef: "main" },
      },
    });
  });

  test("does not overwrite the requester with a bot sender", async (): Promise<void> => {
    const reviewflowPr = createReviewflowPr({
      autoMergeRequestedBy: { id: 1, login: "human" },
    });

    await recordAutoMergeRequest({
      repoContext,
      reviewflowPr,
      sender: reviewflowBot,
      baseRef: "main",
    });

    expect(reviewflowPr.autoMergeRequestedBy).toEqual({
      id: 1,
      login: "human",
    });
    expect(partialUpdateOne).not.toHaveBeenCalled();
  });
});

describe("setAutoMergeRequestedBy", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("unsets the requester", async (): Promise<void> => {
    const reviewflowPr = createReviewflowPr({
      autoMergeRequestedBy: { id: 1, login: "human" },
    });

    await setAutoMergeRequestedBy({
      appContext: appContext as never,
      reviewflowPr,
      requestedBy: null,
    });

    expect(reviewflowPr.autoMergeRequestedBy).toBeUndefined();
    expect(partialUpdateOne).toHaveBeenCalledWith(reviewflowPr, {
      $unset: { autoMergeRequestedBy: true },
    });
  });

  test("writes nothing when there is no requester to unset", async (): Promise<void> => {
    await setAutoMergeRequestedBy({
      appContext: appContext as never,
      reviewflowPr: createReviewflowPr(),
      requestedBy: null,
    });

    expect(partialUpdateOne).not.toHaveBeenCalled();
  });
});

describe("findLastHumanApprover", (): void => {
  test("ignores bot approvals", (): void => {
    expect(
      findLastHumanApprover(
        repoContext,
        createReviewflowPr({
          reviews: { approved: [reviewflowBot] },
        } as unknown as Partial<ReviewflowPr>),
      ),
    ).toBeUndefined();
  });

  test("picks the human who approved last", (): void => {
    expect(
      findLastHumanApprover(
        repoContext,
        createReviewflowPr({
          reviews: {
            approved: [otherHuman, human, reviewflowBot],
            reviewed: [
              { ...otherHuman, endedAt: new Date("2026-12-11T10:00:00Z") },
              { ...human, endedAt: new Date("2026-12-11T09:00:00Z") },
            ],
          },
        } as unknown as Partial<ReviewflowPr>),
      ),
    ).toEqual(otherHuman);
  });
});
