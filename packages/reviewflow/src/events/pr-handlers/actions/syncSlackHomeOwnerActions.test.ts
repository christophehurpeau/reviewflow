import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { createEmptyReviews } from "../utils/groupReviewsWithState.ts";
import { syncSlackHomeOwnerActions } from "./syncSlackHomeOwnerActions.ts";

const author = { id: 1, login: "author" };
const reviewer = { id: 42, login: "reviewer", type: "User" };
const automergeLabelName = "automerge";

const partialUpdateOne = vi.fn();
const updateHome = vi.fn();

const appContext = {
  mongoStores: { prs: { partialUpdateOne } },
} as unknown as AppContext;
const repoContext = {
  options: {
    ...defaultAccountOptions,
    labels: {
      ...defaultAccountOptions.labels,
      roles: { "merge/automerge": { name: automergeLabelName } },
    },
  },
  slack: { updateHome },
} as unknown as RepoContext;

const buildPr = (overrides: Partial<ReviewflowPr> = {}): ReviewflowPr =>
  ({
    isClosed: false,
    isDraft: false,
    labels: [],
    reviews: createEmptyReviews(),
    ...overrides,
  }) as unknown as ReviewflowPr;

const approved = { ...createEmptyReviews(), approved: [reviewer] };

const changesRequested: Partial<ReviewflowPr> = {
  reviews: {
    ...createEmptyReviews(),
    changesRequested: [reviewer],
    reviewed: [{ ...reviewer, endedAt: new Date("2026-02-01T09:00:00Z") }],
  },
};

const pushed: Partial<ReviewflowPr> = {
  ...changesRequested,
  lastPushes: [{ userId: 1, at: new Date("2026-02-01T10:00:00Z") }],
};

const sync = (
  reviewflowPr: ReviewflowPr,
  pullRequest: { closed_at?: string; draft?: boolean } = {},
): Promise<void> =>
  syncSlackHomeOwnerActions({
    appContext,
    repoContext,
    pullRequest: { user: author, assignees: [author], ...pullRequest },
    reviewflowPr,
  });

const expectRepublished = (): void => {
  expect(updateHome).toHaveBeenCalledExactlyOnceWith(author);
  expect(partialUpdateOne).toHaveBeenCalledOnce();
};

const expectNothing = (): void => {
  expect(updateHome).not.toHaveBeenCalled();
  expect(partialUpdateOne).not.toHaveBeenCalled();
};

describe("syncSlackHomeOwnerActions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("republishes once a push lets the review be asked again", async () => {
    const reviewflowPr = buildPr(pushed);
    await sync(reviewflowPr);
    await sync(reviewflowPr);

    expectRepublished();
    expect(reviewflowPr.slackHomeOwnerActions).toEqual({
      canMerge: false,
      reviewerIdsToAskAgain: [reviewer.id],
    });
  });

  test("does nothing for a request for changes without a push", async () => {
    await sync(buildPr(changesRequested));

    expectNothing();
  });

  test("republishes once ready to merge", async () => {
    await sync(buildPr({ reviews: approved }));

    expectRepublished();
  });

  test.each<[string, Partial<ReviewflowPr>]>([
    ["the automerge label", { labels: [{ id: 7, name: automergeLabelName }] }],
    ["an automerge request", { autoMergeRequestedBy: author }],
  ])("republishes once %s takes the merge away", async (_, overrides) => {
    await sync(
      buildPr({
        reviews: approved,
        slackHomeOwnerActions: { canMerge: true, reviewerIdsToAskAgain: [] },
        ...overrides,
      }),
    );

    expectRepublished();
  });

  test("republishes once the merge comes back", async () => {
    await sync(
      buildPr({
        reviews: approved,
        slackHomeOwnerActions: { canMerge: false, reviewerIdsToAskAgain: [] },
      }),
    );

    expectRepublished();
  });

  test("republishes once an approved draft is made ready", async () => {
    // the stored state is the one from before the event
    await sync(buildPr({ reviews: approved, isDraft: true }), { draft: false });

    expectRepublished();
  });

  test("reads the draft of the payload over the stored one", async () => {
    await sync(buildPr({ reviews: approved }), { draft: true });

    expectNothing();
  });

  test("keeps the stored draft when the payload does not tell", async () => {
    await sync(buildPr({ reviews: approved, isDraft: true }));

    expectNothing();
  });

  test("republishes for a reopened pull request still stored closed", async () => {
    await sync(buildPr({ ...pushed, isClosed: true }));

    expectRepublished();
  });

  test("leaves a closed pull request to its own event", async () => {
    await sync(buildPr({ reviews: approved }), {
      closed_at: "2026-02-02T00:00:00Z",
    });

    expectNothing();
  });
});
