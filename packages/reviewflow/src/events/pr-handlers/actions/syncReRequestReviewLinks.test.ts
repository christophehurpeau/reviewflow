import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { createEmptyReviews } from "../utils/groupReviewsWithState.ts";
import { syncReRequestReviewLinks } from "./syncReRequestReviewLinks.ts";

const reviewer = { id: 42, login: "reviewer", type: "User" };
const recipient = { id: 1, login: "author" };

const findAll = vi.fn();
const partialUpdateOneMessage = vi.fn();
const partialUpdateOnePr = vi.fn();
const updateMessage = vi.fn();

const appContext = {
  mongoStores: {
    slackSentMessages: { findAll, partialUpdateOne: partialUpdateOneMessage },
    prs: { partialUpdateOne: partialUpdateOnePr },
  },
} as unknown as AppContext;
const repoContext = {
  accountEmbed: { id: 2, type: "Organization" },
  slack: { updateMessage },
} as unknown as RepoContext;

const sentMessage = {
  message: { text: "with" },
  reRequestReviewTexts: { withLink: "with", withoutLink: "without" },
  sentTo: [{ user: recipient, channel: "D1", ts: "1" }],
};

const buildPr = (
  isLinkShown: boolean,
  reviews: Partial<ReviewflowPr["reviews"]> = {},
): ReviewflowPr =>
  ({
    isClosed: false,
    lastPushes: [{ userId: 1, at: new Date("2026-02-01T10:00:00Z") }],
    reviews: {
      ...createEmptyReviews(),
      changesRequested: [reviewer],
      reviewed: [{ ...reviewer, endedAt: new Date("2026-02-01T09:00:00Z") }],
      ...reviews,
    },
    reRequestReviewMessages: [
      { reviewId: 5, reviewerId: reviewer.id, isLinkShown },
    ],
  }) as unknown as ReviewflowPr;

const sync = (
  reviewflowPr: ReviewflowPr,
  pullRequest: { closed_at?: string } = {},
): Promise<void> =>
  syncReRequestReviewLinks({
    appContext,
    repoContext,
    pullRequest,
    reviewflowPr,
  });

const expectText = (text: string): void => {
  expect(updateMessage).toHaveBeenCalledExactlyOnceWith(
    recipient,
    "1",
    "D1",
    expect.objectContaining({ text }),
  );
};

describe("syncReRequestReviewLinks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findAll.mockResolvedValue([sentMessage]);
    updateMessage.mockResolvedValue({ ts: "1", channel: "D1" });
  });

  test("reads and sends nothing while nothing changes", async () => {
    await sync(buildPr(true));

    expect(findAll).not.toHaveBeenCalled();
    expect(updateMessage).not.toHaveBeenCalled();
    expect(partialUpdateOnePr).not.toHaveBeenCalled();
  });

  test.each<[string, ReviewflowPr, { closed_at?: string }]>([
    [
      "the reviewer is asked again",
      buildPr(true, {
        changesRequested: [],
        reviewRequested: [reviewer],
      }),
      {},
    ],
    [
      "the reviewer approves",
      buildPr(true, { changesRequested: [], approved: [reviewer] }),
      {},
    ],
    [
      "the pull request is closed",
      buildPr(true),
      { closed_at: "2026-02-01T11:00:00Z" },
    ],
  ])("removes the link once %s", async (_, reviewflowPr, pullRequest) => {
    await sync(reviewflowPr, pullRequest);

    expectText("without");
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        reRequestReviewMessages: [
          { reviewId: 5, reviewerId: reviewer.id, isLinkShown: false },
        ],
      },
    });
  });

  test("tries a refused update again at the next events, a few times", async () => {
    updateMessage.mockResolvedValue(null);
    const reviewflowPr = buildPr(false);

    for (let event = 0; event < 5; event++) await sync(reviewflowPr);

    expect(updateMessage).toHaveBeenCalledTimes(3);
    expect(findAll).toHaveBeenCalledTimes(3);
    expect(reviewflowPr.reRequestReviewMessages).toEqual([
      {
        reviewId: 5,
        reviewerId: reviewer.id,
        isLinkShown: true,
        failedUpdates: 3,
      },
    ]);
  });

  test("stops trying once slack takes the update", async () => {
    updateMessage.mockResolvedValueOnce(null);
    const reviewflowPr = buildPr(false);

    for (let event = 0; event < 3; event++) await sync(reviewflowPr);

    expect(updateMessage).toHaveBeenCalledTimes(2);
    expect(reviewflowPr.reRequestReviewMessages).toEqual([
      { reviewId: 5, reviewerId: reviewer.id, isLinkShown: true },
    ]);
  });

  test("moves the link off the message of an earlier request", async () => {
    const reviewflowPr = buildPr(true);
    reviewflowPr.reRequestReviewMessages!.push({
      reviewId: 6,
      reviewerId: reviewer.id,
      isLinkShown: false,
    });

    await sync(reviewflowPr);

    expect(findAll).toHaveBeenCalledTimes(2);
    expect(reviewflowPr.reRequestReviewMessages).toEqual([
      { reviewId: 6, reviewerId: reviewer.id, isLinkShown: true },
    ]);
  });

  test("keeps a message marked as done struck", async () => {
    findAll.mockResolvedValue([{ ...sentMessage, isMarkedAsDone: true }]);

    await sync(buildPr(false));

    expectText("~with~");
    expect(partialUpdateOneMessage).toHaveBeenCalledWith(expect.anything(), {
      $set: { message: expect.objectContaining({ text: "with" }) },
    });
  });

  test("leaves the messages without the texts of the link alone", async () => {
    findAll.mockResolvedValue([
      { message: sentMessage.message, sentTo: sentMessage.sentTo },
    ]);

    await sync(buildPr(false));

    expect(updateMessage).not.toHaveBeenCalled();
    expect(partialUpdateOneMessage).not.toHaveBeenCalled();
  });
});
