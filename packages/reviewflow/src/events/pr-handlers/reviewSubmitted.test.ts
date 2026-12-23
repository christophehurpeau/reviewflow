import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestOpened from "../../__fixtures__/pull_request_30.opened.json";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import {
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
  storedPrIdentity,
} from "../../tests/setup.ts";
import { createEmptyReviews } from "./utils/groupReviewsWithState.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

describe("review submitted", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  const findOnePr = vi.fn();
  const flowDates = {
    createdAt: new Date("2021-11-10T16:18:08Z"),
    openedAt: new Date("2021-11-10T16:18:08Z"),
  };

  const graphqlRequests = vi.fn();
  let approverThreads: unknown[] = [];

  const receiveReview = (
    reviewerLogin: string,
    state: "approved" | "commented" = "commented",
  ) =>
    probot.receive({
      id: "1",
      name: "pull_request_review",
      payload: {
        action: "submitted",
        pull_request: pullRequestOpened.payload.pull_request,
        repository: pullRequestOpened.payload.repository,
        organization: pullRequestOpened.payload.organization,
        installation: pullRequestOpened.payload.installation,
        sender: { ...pullRequestOpened.payload.sender, login: reviewerLogin },
        review: {
          id: 5,
          commit_id: "approved",
          user: {
            ...pullRequestOpened.payload.sender,
            id: reviewerLogin === "reviewer" ? 42 : 302_891,
            login: reviewerLogin,
          },
          state,
          body: null,
          html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
        },
      } as any,
    });

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    findOnePr.mockReset();
    graphqlRequests.mockReset();
    approverThreads = [];
    probot = await initializeProbotApp({
      prs: { findOne: findOnePr, partialUpdateOne: partialUpdateOnePr },
      orgMembers: { findOne: () => Promise.resolve(undefined) },
    });
    mockAccessToken();
    mockLabels();
    // before the generic post below, which would answer graphql too
    nock("https://api.github.com")
      .persist()
      .post("/graphql", (body: { query?: string }) => {
        if (typeof body.query !== "string") return false;
        graphqlRequests(body);
        return true;
      })
      .reply(200, () => {
        const [lastBody] = graphqlRequests.mock.lastCall as [{ query: string }];
        if (lastBody.query.startsWith("mutation")) return { data: {} };
        return {
          data: {
            repository: {
              pullRequest: {
                reviewThreads: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: approverThreads,
                },
              },
            },
          },
        };
      });
    nock("https://api.github.com")
      .persist()
      .get(/\/issues\/comments\/1/)
      .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
      .get(/\/check-runs/)
      .reply(200, { check_runs: [] })
      .get(/\/status/)
      .reply(200, { statuses: [] })
      .get(/\/pulls\/30$/)
      .reply(200, pullRequestOpened.payload.pull_request)
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/(reviews|requested_reviewers)/)
      .reply(200, []);
    nock("https://api.github.com")
      .persist()
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, {});
    nock("https://api.github.com").persist().delete(/.*/).reply(200, {});
  });

  test("stores the receipt time of a review", async () => {
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: createEmptyReviews(),
      assignees: [],
      flowDates,
    });

    await receiveReview("reviewer");

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: { "flowDates.lastReviewSubmittedAt": expect.any(Date) },
    });
  });

  test("leaves a document without flowDates untouched", async () => {
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: createEmptyReviews(),
      assignees: [],
    });

    await receiveReview("reviewer");

    expect(partialUpdateOnePr).toHaveBeenCalled();
    expect(partialUpdateOnePr).not.toHaveBeenCalledWith(expect.anything(), {
      $set: { "flowDates.lastReviewSubmittedAt": expect.anything() },
    });
  });

  test("resolves the approver's threads on approval", async () => {
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: createEmptyReviews(),
      assignees: [],
      unresolvedThreads: [
        {
          rootCommentId: 1,
          url: "u1",
          path: "a.ts",
          authorLogin: "reviewer",
          reviewId: 3,
        },
        {
          rootCommentId: 2,
          url: "u2",
          path: "a.ts",
          authorLogin: "other",
          reviewId: 4,
        },
        {
          rootCommentId: 3,
          url: "u3",
          path: "a.ts",
          authorLogin: "reviewer",
          reviewId: 4,
        },
      ],
    });
    approverThreads = [
      {
        id: "T_1",
        isResolved: false,
        root: {
          nodes: [
            {
              databaseId: 1,
              author: { databaseId: 42 },
              originalCommit: { oid: "before-push" },
            },
          ],
        },
        latest: {
          nodes: [
            {
              author: { databaseId: 42 },
              pullRequestReview: { databaseId: 3 },
            },
          ],
        },
      },
      {
        id: "T_2",
        isResolved: false,
        root: {
          nodes: [
            {
              databaseId: 2,
              author: { databaseId: 7 },
              originalCommit: { oid: "before-push" },
            },
          ],
        },
        latest: {
          nodes: [
            {
              author: { databaseId: 7 },
              pullRequestReview: { databaseId: 4 },
            },
          ],
        },
      },
      {
        // commented on its own right before approving
        id: "T_3",
        isResolved: false,
        root: {
          nodes: [
            {
              databaseId: 3,
              author: { databaseId: 42 },
              originalCommit: { oid: "approved" },
            },
          ],
        },
        latest: {
          nodes: [
            {
              author: { databaseId: 42 },
              pullRequestReview: { databaseId: 4 },
            },
          ],
        },
      },
    ];

    await receiveReview("reviewer", "approved");
    const mutation = graphqlRequests.mock.calls
      .map(([body]) => body as { query: string; variables: unknown })
      .find(({ query }) => query.startsWith("mutation"));
    expect(graphqlRequests).toHaveBeenCalledWith(
      expect.objectContaining({
        variables: expect.objectContaining({ number: 30 }),
      }),
    );
    expect(mutation?.variables).toEqual({ t0: "T_1" });
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        unresolvedThreads: [
          {
            rootCommentId: 2,
            url: "u2",
            path: "a.ts",
            authorLogin: "other",
            reviewId: 4,
          },
          {
            rootCommentId: 3,
            url: "u3",
            path: "a.ts",
            authorLogin: "reviewer",
            reviewId: 4,
          },
        ],
      },
    });
  });

  test("resolves no thread on a review that is not an approval", async () => {
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: createEmptyReviews(),
      assignees: [],
    });

    await receiveReview("reviewer");

    expect(graphqlRequests).not.toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.stringContaining("approverThreads"),
      }),
    );
  });
});
