import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestOpened from "../../__fixtures__/pull_request_30.opened.json";
import { reloadAccountOptions } from "../../context/accountContexts.ts";
import type { TeamSlack } from "../../context/slack/TeamSlack.ts";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import {
  fixturesAccountOptions,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
  storedPrIdentity,
} from "../../tests/setup.ts";
import { createEmptyReviews } from "./utils/groupReviewsWithState.ts";

const { postMessage } = vi.hoisted(() => ({
  postMessage: vi.fn<TeamSlack["postMessage"]>(() => Promise.resolve(null)),
}));

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve({ ...voidTeamSlack(), postMessage }),
}));

nock.disableNetConnect();

describe("review submitted", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  const findOnePr = vi.fn();
  const insertOneSlackSentMessage = vi.fn();
  const flowDates = {
    createdAt: new Date("2021-11-10T16:18:08Z"),
    openedAt: new Date("2021-11-10T16:18:08Z"),
  };

  const graphqlRequests = vi.fn();
  let approverThreads: unknown[] = [];
  let accountOptions = fixturesAccountOptions;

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
    insertOneSlackSentMessage.mockClear();
    graphqlRequests.mockReset();
    approverThreads = [];
    accountOptions = fixturesAccountOptions;
    probot = await initializeProbotApp({
      prs: { findOne: findOnePr, partialUpdateOne: partialUpdateOnePr },
      slackSentMessages: { insertOne: insertOneSlackSentMessage },
      orgMembers: { findOne: () => Promise.resolve(undefined) },
      accountOptions: {
        findByKey: (id: number) =>
          Promise.resolve({
            _id: id,
            accountType: "Organization",
            options: accountOptions,
          }),
      },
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

  describe("assignment of a bot's pull request", () => {
    const { pull_request: pullRequest, sender } = pullRequestOpened.payload;
    const bot = {
      ...sender,
      id: 29_139_614,
      login: "renovate[bot]",
      type: "Bot",
    };
    const reviewer = { ...sender, id: 42, login: "reviewer", type: "User" };
    const assigned = vi.fn();

    interface ReviewOptions {
      state?: "approved" | "changes_requested" | "commented";
      author?: typeof sender;
      reviewedBy?: typeof sender;
      currentAssignees?: (typeof sender)[];
      autoAssignToCreator?: boolean;
      /** what GitHub answers to the assignment */
      reply?: { status: number; body: Record<string, unknown> };
    }

    const review = async ({
      state = "approved",
      author = bot,
      reviewedBy = reviewer,
      currentAssignees = [],
      autoAssignToCreator = true,
      reply = { status: 201, body: { assignees: [reviewedBy] } },
    }: ReviewOptions = {}): Promise<void> => {
      assigned.mockReset();
      const reviewedPr = {
        ...pullRequest,
        user: author,
        assignees: currentAssignees,
      };

      // the mocks of the outer `beforeEach` would answer first
      nock.cleanAll();
      mockAccessToken();
      mockLabels();
      nock("https://api.github.com")
        .persist()
        .post(/\/issues\/30\/assignees$/)
        .reply(reply.status, async (request: Request) => {
          assigned(await request.json());
          return reply.body as any;
        })
        .get(/\/pulls\/30$/)
        .reply(200, reviewedPr as any)
        .get(/\/issues\/comments\/1/)
        .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
        .get(/\/check-runs/)
        .reply(200, { check_runs: [] })
        .get(/\/status/)
        .reply(200, { statuses: [] })
        .get(/\/(commits|reviews|requested_reviewers)/)
        .reply(200, [])
        .post("/graphql")
        .reply(200, {
          data: {
            repository: {
              pullRequest: {
                reviewThreads: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [],
                },
              },
            },
          },
        })
        .patch(/.*/)
        .reply(200, {})
        .post(/\/labels$/)
        .reply(200, [])
        .post(/\/(statuses|comments|check-runs|requested_reviewers)/)
        .reply(200, {})
        .delete(/.*/)
        .reply(200, {});

      accountOptions = { ...fixturesAccountOptions, autoAssignToCreator };
      await reloadAccountOptions(pullRequestOpened.payload.repository.owner.id);
      findOnePr.mockResolvedValue({
        ...storedPrIdentity,
        commentId: 1,
        reviews: createEmptyReviews(),
        assignees: [],
        unresolvedThreads: [],
      });

      await probot.receive({
        id: "1",
        name: "pull_request_review",
        payload: {
          ...pullRequestOpened.payload,
          action: "submitted",
          pull_request: reviewedPr,
          sender: reviewedBy,
          review: {
            id: 5,
            commit_id: "approved",
            user: reviewedBy,
            state,
            body: null,
            html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
          },
        } as any,
      });
    };

    const expectReviewProcessed = (): void => {
      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $set: expect.objectContaining({ reviews: expect.anything() }),
      });
    };

    test.each(["approved", "changes_requested"] as const)(
      "assigns and stores the reviewer when %s",
      async (state) => {
        await review({ state });

        expect(assigned).toHaveBeenCalledExactlyOnceWith({
          assignees: ["reviewer"],
        });
        expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
          $set: {
            assignees: [expect.objectContaining({ id: 42, login: "reviewer" })],
          },
        });
      },
    );

    test.each<[string, ReviewOptions]>([
      ["the review only comments", { state: "commented" }],
      ["the author is a person", { author: sender }],
      [
        "the reviewer is a bot",
        { reviewedBy: { ...bot, id: 7, login: "other[bot]" } },
      ],
      ["someone is assigned already", { currentAssignees: [sender] }],
      ["the option is off", { autoAssignToCreator: false }],
    ])("assigns nobody when %s", async (_, options) => {
      await review(options);

      expectReviewProcessed();
      expect(assigned).not.toHaveBeenCalled();
    });

    test("stores nobody when GitHub ignores the reviewer", async () => {
      await review({ reply: { status: 201, body: { assignees: [] } } });

      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $set: { assignees: [] },
      });
    });

    test("still processes the review when the assignment fails", async () => {
      await review({ reply: { status: 403, body: { message: "Forbidden" } } });

      expect(assigned).toHaveBeenCalled();
      expectReviewProcessed();
    });
  });

  describe("links of a review message", () => {
    const { pull_request: pullRequest, sender } = pullRequestOpened.payload;
    const reviewer = { ...sender, id: 42, login: "reviewer", type: "User" };
    const assignee = { ...sender, id: 43, login: "assignee", type: "User" };
    const follower = { ...sender, id: 44, login: "follower", type: "User" };
    const automergeLabel = { id: 1_285_313_520, name: "automerge" };
    const mergeLink = "/merge?prId=pr-id|Merge>";
    const requestReviewLink = "/request-review?prId=pr-id|Re-request review>";

    interface ApproveOptions {
      state?: "approved" | "changes_requested" | "commented";
      overrides?: Record<string, unknown>;
      reviewerType?: "Bot" | "User";
    }

    /** the text sent to each account, by its id */
    const approve = async ({
      state = "approved",
      overrides = {},
      reviewerType = "User",
    }: ApproveOptions = {}): Promise<Map<number, string>> => {
      postMessage.mockClear();
      const reviewedBy = { ...reviewer, type: reviewerType };
      const reviewedPr = {
        ...pullRequest,
        assignees: [assignee],
        ...overrides,
      };

      // the mocks of the outer `beforeEach` would answer first
      nock.cleanAll();
      mockAccessToken();
      mockLabels();
      nock("https://api.github.com")
        .persist()
        .get(/\/pulls\/30$/)
        .reply(200, reviewedPr as any)
        .get(/\/pulls\/30\/reviews/)
        .reply(200, [
          {
            id: 4,
            user: follower,
            state: "COMMENTED",
            author_association: "MEMBER",
            submitted_at: "2021-11-10T17:00:00Z",
          },
          {
            id: 5,
            user: reviewedBy,
            state: state.toUpperCase(),
            author_association: "MEMBER",
            submitted_at: "2021-11-10T18:00:00Z",
          },
        ] as any)
        .get(/\/collaborators\/reviewer\/permission$/)
        .reply(200, { permission: "write" })
        .get(/\/issues\/comments\/1/)
        .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
        .get(/\/check-runs/)
        .reply(200, { check_runs: [] })
        .get(/\/status/)
        .reply(200, { statuses: [] })
        .get(/\/(commits|requested_reviewers)/)
        .reply(200, [])
        .post("/graphql")
        .reply(200, {
          data: {
            repository: {
              pullRequest: {
                reviewThreads: {
                  pageInfo: { hasNextPage: false, endCursor: null },
                  nodes: [],
                },
              },
            },
          },
        })
        .patch(/.*/)
        .reply(200, {})
        .put(/.*/)
        .reply(200, {})
        .post(/\/labels$/)
        .reply(200, [])
        .post(/.*/)
        .reply(200, {})
        .delete(/.*/)
        .reply(200, []);

      findOnePr.mockResolvedValue({
        ...storedPrIdentity,
        _id: "pr-id",
        commentId: 1,
        reviews: createEmptyReviews(),
        assignees: [],
        unresolvedThreads: [],
      });

      await probot.receive({
        id: "1",
        name: "pull_request_review",
        payload: {
          ...pullRequestOpened.payload,
          action: "submitted",
          pull_request: reviewedPr,
          sender: reviewedBy,
          review: {
            id: 5,
            commit_id: "approved",
            user: reviewedBy,
            state,
            body: null,
            html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
          },
        } as any,
      });

      return new Map(
        postMessage.mock.calls.map(([, user, message]) => [
          user.id,
          message.text,
        ]),
      );
    };

    test("is sent to the owner and the assignees, not to the followers", async () => {
      const texts = await approve();

      expect(texts.get(sender.id)).toContain(mergeLink);
      expect(texts.get(assignee.id)).toContain(mergeLink);
      expect(texts.get(follower.id)).toContain("approves");
      expect(texts.get(follower.id)).not.toContain("/merge?");
    });

    test.each<[string, ApproveOptions]>([
      ["the review only comments", { state: "commented" }],
      ["the review requests changes", { state: "changes_requested" }],
      [
        "another review is still requested",
        { overrides: { requested_reviewers: [follower] } },
      ],
      [
        "reviewflow merges on this approval",
        { overrides: { labels: [automergeLabel], mergeable_state: "clean" } },
      ],
      [
        "GitHub's auto-merge is enabled",
        { overrides: { auto_merge: { enabled_by: sender } } },
      ],
    ])("is left out when %s", async (_, options) => {
      const texts = await approve(options);

      expect(texts.get(sender.id)).toBeDefined();
      expect([...texts.values()].join("\n")).not.toContain("/merge?");
    });

    /** the texts kept to edit the stored messages, by recipient */
    const storedTexts = () =>
      new Map(
        insertOneSlackSentMessage.mock.calls.map(
          ([{ sentTo, reRequestReviewTexts }]) => [
            sentTo[0].user.id,
            reRequestReviewTexts,
          ],
        ),
      );

    const storedSentMessages = () => {
      postMessage.mockImplementation((_, user) =>
        Promise.resolve({ ts: "1", channel: "D1", user }),
      );
    };

    test("keeps the link of a changes request for later, but not for followers", async () => {
      storedSentMessages();

      const texts = await approve({ state: "changes_requested" });

      expect([...texts.values()].join("\n")).not.toContain("/request-review?");
      for (const id of [sender.id, assignee.id]) {
        expect(storedTexts().get(id)).toEqual({
          withoutLink: texts.get(id),
          withLink: expect.stringContaining(requestReviewLink),
        });
      }
      expect(storedTexts().has(follower.id)).toBe(true);
      expect(storedTexts().get(follower.id)).toBeUndefined();
      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $set: {
          reRequestReviewMessages: [
            { reviewId: 5, reviewerId: 42, isLinkShown: false },
          ],
        },
      });
    });

    test.each<[string, ApproveOptions]>([
      ["the review approves", { state: "approved" }],
      [
        "the reviewer is a bot",
        { state: "changes_requested", reviewerType: "Bot" },
      ],
      ["the review only comments", { state: "commented" }],
    ])("keeps no link when %s", async (_, options) => {
      storedSentMessages();

      await approve(options);

      expect([...storedTexts().values()].filter(Boolean)).toEqual([]);
      expect(partialUpdateOnePr).not.toHaveBeenCalledWith(expect.anything(), {
        $set: { reRequestReviewMessages: expect.anything() },
      });
    });
  });
});
