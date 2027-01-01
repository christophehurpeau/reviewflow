import { describe, expect, test } from "vitest";
import type { RequestReviewStepParams } from "./request-review-step.ts";
import { canAskReviewAgain, requestReviewStep } from "./request-review-step.ts";

type PullRequest = RequestReviewStepParams["pullRequest"];

const review = (
  author: string,
  state: PullRequest["reviews"][number]["state"],
): PullRequest["reviews"][number] => ({ author, state, submittedAt: null });

const step = (overrides: Partial<PullRequest> = {}) =>
  requestReviewStep({
    viewer: "author",
    pullRequest: {
      state: "open",
      viewerCanUpdate: true,
      headSha: "head",
      requestedReviewers: [],
      reviews: [review("alice", "changesRequested")],
      ...overrides,
    },
  });

const asked = (login: string): PullRequest["requestedReviewers"][number] => ({
  kind: "user",
  login,
  avatarUrl: null,
});

describe("requestReviewStep", () => {
  test("asks again everyone whose changes request stands", () => {
    expect(
      step({
        reviews: [
          review("alice", "changesRequested"),
          review("bob", "changesRequested"),
          review("carol", "approved"),
          review("dave", "dismissed"),
        ],
      }),
    ).toEqual({
      kind: "request",
      logins: ["alice", "bob"],
      edit: {
        kind: "reviewers",
        add: ["alice", "bob"],
        remove: [],
        addTeams: [],
        removeTeams: [],
      },
    });
  });

  test("leaves out who was already asked again", () => {
    expect(
      step({
        reviews: [
          review("alice", "changesRequested"),
          review("bob", "changesRequested"),
        ],
        requestedReviewers: [asked("alice")],
      }),
    ).toMatchObject({ kind: "request", logins: ["bob"] });
  });

  const onHead = (author: string) => ({
    ...review(author, "changesRequested"),
    commitOid: "head",
  });

  test("leaves out who requested changes on the current head", () => {
    expect(
      step({
        reviews: [
          { ...review("alice", "changesRequested"), commitOid: "older" },
          onHead("bob"),
          review("carol", "changesRequested"),
        ],
      }),
    ).toMatchObject({ kind: "request", logins: ["alice", "carol"] });
  });

  const botReview = {
    ...review("robot", "changesRequested"),
    authorIsBot: true,
  };

  test("leaves bots out", () => {
    expect(
      step({
        reviews: [botReview, review("alice", "changesRequested")],
      }),
    ).toMatchObject({ kind: "request", logins: ["alice"] });
  });

  const deletedReview = {
    ...review("ghost", "changesRequested"),
    authorIsDeleted: true,
  };

  test("leaves deleted accounts out", () => {
    expect(
      step({
        reviews: [deletedReview, review("alice", "changesRequested")],
      }),
    ).toMatchObject({ kind: "request", logins: ["alice"] });
    expect(step({ reviews: [deletedReview] })).toEqual({
      kind: "refused",
      reason:
        "Only deleted accounts or bots are requesting changes, and a review cannot be requested from them.",
    });
    expect(
      canAskReviewAgain(
        { state: "open", viewerCanUpdate: true },
        "author",
        deletedReview,
      ),
    ).toBe(false);
  });

  test("works on a draft", () => {
    expect(step({ state: "draft" })).toMatchObject({ kind: "request" });
  });

  test.each<[string, Partial<PullRequest>, string]>([
    ["merged", { state: "merged" }, "This pull request is already merged."],
    ["closed", { state: "closed" }, "This pull request is closed."],
    [
      "without a standing changes request",
      { reviews: [review("alice", "approved")] },
      "No one is requesting changes.",
    ],
    [
      "where only bots request changes",
      {
        reviews: [
          {
            ...review("robot", "changesRequested"),
            authorIsBot: true,
          },
        ],
      },
      "Only bots are requesting changes, and a review cannot be requested from them.",
    ],
    [
      "already asked again",
      { requestedReviewers: [asked("alice")] },
      "A review is already requested again from @alice.",
    ],
    [
      "without a commit pushed since",
      {
        reviews: [
          { ...review("alice", "changesRequested"), commitOid: "head" },
        ],
      },
      "No commits were pushed since changes were requested.",
    ],
    [
      "not the viewer's to update",
      { viewerCanUpdate: false },
      "You do not have permission to request reviews on this pull request.",
    ],
    [
      "waiting on the viewer only",
      { reviews: [review("author", "changesRequested")] },
      "You cannot request your own review.",
    ],
  ])("refuses a pull request %s", (_, overrides, reason) => {
    expect(step(overrides)).toEqual({ kind: "refused", reason });
  });
});

describe("canAskReviewAgain", () => {
  const pullRequest = { state: "open", viewerCanUpdate: true } as const;

  test("is offered for another reviewer of an unmerged pull request", () => {
    const alice = { author: "alice" };
    expect(canAskReviewAgain(pullRequest, "author", alice)).toBe(true);
    expect(canAskReviewAgain(pullRequest, "author", { author: "author" })).toBe(
      false,
    );
    expect(
      canAskReviewAgain(pullRequest, "author", {
        author: "robot",
        authorIsBot: true,
      }),
    ).toBe(false);
    expect(
      canAskReviewAgain({ ...pullRequest, state: "merged" }, "author", alice),
    ).toBe(false);
  });
});
