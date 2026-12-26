import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { toStatsWeeks } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import type { Probot } from "probot";
import pullRequestClosed from "../../__fixtures__/pull_request.closed.json";
import pullRequestReopened from "../../__fixtures__/pull_request.reopened.json";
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

// the fixtures' pull request is created on a Friday
const createdAt = new Date("2019-10-04T10:13:46Z");
const openedWeek = new Date("2019-09-30T00:00:00Z");
// closed on a Wednesday, two weeks later
const closedAtIso = "2019-10-16T09:00:00Z";
const closedAt = new Date(closedAtIso);
const endedWeek = new Date("2019-10-14T00:00:00Z");

const closedPullRequest = (merged: boolean) => ({
  ...pullRequestClosed.payload.pull_request,
  closed_at: closedAtIso,
  merged_at: merged ? closedAtIso : null,
  merged,
});

const prsStoreMethods = [
  "findAll",
  "findOne",
  "insertOne",
  "partialUpdateByKey",
  "partialUpdateMany",
  "partialUpdateOne",
] as const;

describe("flow dates and stats weeks written by the handlers", (): void => {
  let stores: TestMongoStores;
  let probot: Probot;
  /** what github answers for the pull request, whatever webhook was missed */
  let pullRequestOnGithub: object;
  let reviewsOnGithub: object[];

  const receive = (name: string, payload: unknown): Promise<void> =>
    probot.receive({ id: "1", name, payload } as any);

  const receiveOpened = (): Promise<void> =>
    receive("pull_request", pullRequestOpened.payload);

  const receiveClosed = (merged: boolean): Promise<void> =>
    receive("pull_request", {
      ...pullRequestClosed.payload,
      pull_request: closedPullRequest(merged),
    });

  const receiveReopened = (): Promise<void> =>
    receive("pull_request", pullRequestReopened.payload);

  const insertPrWithoutFlowDates = (): Promise<ReviewflowPr> =>
    stores.prs.insertOne({
      ...storedPrIdentity,
      account: { ...storedPrIdentity.account, type: "Organization" },
      commentId: 1,
      title: "Stored before flow dates",
      isDraft: false,
      isClosed: false,
      reviews: createEmptyReviews(),
      assignees: [],
      unresolvedThreads: [],
    });

  const readPr = async (): Promise<ReviewflowPr> => {
    const pr = await stores.prs.findOne({ "pr.number": 30 });
    return pr!;
  };

  const weeksOf = ({
    statsOpenedWeek,
    statsEndedWeek,
  }: ReviewflowPr): Pick<
    ReviewflowPr,
    "statsEndedWeek" | "statsOpenedWeek"
  > => ({ statsOpenedWeek, statsEndedWeek });

  const expectWeeksToAgreeWithDates = (pr: ReviewflowPr): void => {
    expect(weeksOf(pr)).toEqual(toStatsWeeks(pr.flowDates!));
  };

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    nock.cleanAll();
    pullRequestOnGithub = closedPullRequest(true);
    reviewsOnGithub = [];
    await stores.prs.deleteMany({});
    probot = await initializeProbotApp({
      prs: Object.fromEntries(
        prsStoreMethods.map((method) => [
          method,
          (...args: unknown[]) =>
            (stores.prs[method] as (...args: unknown[]) => unknown)(...args),
        ]),
      ),
    });
    mockAccessToken();
    mockLabels();
    nock("https://api.github.com")
      .persist()
      .get(/\/issues\/30\/comments/)
      .reply(200, [])
      .get(/\/issues\/comments\/1/)
      .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
      .get(/\/check-runs/)
      .reply(200, { check_runs: [] })
      .get(/\/status/)
      .reply(200, { statuses: [] })
      .get(/\/pulls\/30$/)
      .reply(200, () => pullRequestOnGithub)
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/requested_reviewers/)
      .reply(200, [])
      .get(/\/reviews/)
      .reply(200, () => reviewsOnGithub)
      .get(/\/collaborators\/[^/]+\/permission$/)
      .reply(200, { permission: "write" });
    nock("https://api.github.com")
      .persist()
      .patch(/.*/)
      .reply(200, {})
      // before the generic post below, which would answer them too
      .post("/graphql")
      .reply(200, {
        data: {
          repository: {
            pullRequest: {
              reviewThreads: { pageInfo: { hasNextPage: false }, nodes: [] },
            },
          },
        },
      })
      .post(/\/issues\/30\/comments$/)
      .reply(200, { id: 1, body: "This will be auto filled by reviewflow." })
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, {});
    nock("https://api.github.com").persist().delete(/.*/).reply(200, {});
  });

  test("opened: the opening week, no ending week", async () => {
    await receiveOpened();

    const pr = await readPr();
    expect(pr.flowDates).toMatchObject({ createdAt });
    expect(pr.flowDates?.closedAt).toBeFalsy();
    expect(pr.statsOpenedWeek).toEqual(openedWeek);
    expect(pr).not.toHaveProperty("statsEndedWeek");
    expectWeeksToAgreeWithDates(pr);
  });

  test.each([
    { name: "closed without a merge", merged: false },
    { name: "merged", merged: true },
  ])("$name: the ending week with the closing date", async ({ merged }) => {
    await receiveOpened();

    await receiveClosed(merged);

    const pr = await readPr();
    expect(pr).toMatchObject({ isClosed: true, isMerged: merged });
    expect(pr.flowDates).toMatchObject({ createdAt, closedAt });
    expect(weeksOf(pr)).toEqual({
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
    expectWeeksToAgreeWithDates(pr);
  });

  test("reopened: the ending week goes with the closing date", async () => {
    await receiveOpened();
    await receiveClosed(false);

    await receiveReopened();

    const pr = await readPr();
    expect(pr.flowDates).toMatchObject({ createdAt });
    expect(pr.flowDates).not.toHaveProperty("closedAt");
    expect(pr.statsOpenedWeek).toEqual(openedWeek);
    expect(pr).not.toHaveProperty("statsEndedWeek");
    expectWeeksToAgreeWithDates(pr);
  });

  test("closed again after a reopen: the ending week is back", async () => {
    await receiveOpened();
    await receiveClosed(false);
    await receiveReopened();

    await receiveClosed(true);

    const pr = await readPr();
    expect(pr).toMatchObject({ isClosed: true, isMerged: true });
    expect(weeksOf(pr)).toEqual({
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
    expectWeeksToAgreeWithDates(pr);
  });

  test("closed, on a document stored without flow dates: both weeks", async () => {
    await insertPrWithoutFlowDates();

    await receiveClosed(true);

    const pr = await readPr();
    expect(pr.flowDates).toMatchObject({ createdAt, closedAt });
    expect(weeksOf(pr)).toEqual({
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
  });

  test("reopened, on a document stored without flow dates: the opening week", async () => {
    await insertPrWithoutFlowDates();

    await receiveReopened();

    const pr = await readPr();
    expect(pr.flowDates).toMatchObject({ createdAt });
    expect(pr.statsOpenedWeek).toEqual(openedWeek);
    expect(pr).not.toHaveProperty("statsEndedWeek");
  });

  describe("edited, after a webhook was missed", () => {
    const receiveEdited = (pullRequest: object): Promise<void> =>
      receive("pull_request", {
        ...pullRequestOpened.payload,
        action: "edited",
        changes: {},
        pull_request: {
          ...pullRequestOpened.payload.pull_request,
          ...pullRequest,
        },
      });

    test("merged: the ending week, counted as merged", async () => {
      await receiveOpened();

      await receiveEdited({
        state: "closed",
        closed_at: closedAtIso,
        merged_at: closedAtIso,
        merged: true,
      });

      const pr = await readPr();
      expect(pr).toMatchObject({ isClosed: true, isMerged: true });
      expect(pr.flowDates).toMatchObject({ createdAt, closedAt });
      expectWeeksToAgreeWithDates(pr);
    });

    test("reopened: the ending week goes with the closing date", async () => {
      await receiveOpened();
      await receiveClosed(false);
      pullRequestOnGithub = pullRequestOpened.payload.pull_request;

      await receiveEdited({});

      const pr = await readPr();
      expect(pr.isClosed).toBe(false);
      expect(pr.flowDates).not.toHaveProperty("closedAt");
      expect(pr).not.toHaveProperty("statsEndedWeek");
      expectWeeksToAgreeWithDates(pr);
    });
  });

  describe("reviewed", () => {
    const reviewer = { id: 42, login: "reviewer", type: "User" };
    const commentedAt = "2019-10-07T09:00:00Z";
    const approvedAt = "2019-10-08T09:00:00Z";
    const changesRequestedAt = "2019-10-09T09:00:00Z";

    const reviewOf = (state: string, submittedAt: string): object => ({
      id: 5,
      user: reviewer,
      state,
      body: null,
      author_association: "MEMBER",
      commit_id: pullRequestOpened.payload.pull_request.head.sha,
      submitted_at: submittedAt,
      html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
    });

    /** github answers with every review so far, this one included */
    const receiveReview = async (
      state: string,
      submittedAt: string,
    ): Promise<void> => {
      const review = reviewOf(state, submittedAt);
      reviewsOnGithub = [...reviewsOnGithub, review];
      await receive("pull_request_review", {
        ...pullRequestOpened.payload,
        action: "submitted",
        sender: reviewer,
        review: { ...review, state: state.toLowerCase() },
      });
    };

    beforeEach(() => {
      pullRequestOnGithub = pullRequestOpened.payload.pull_request;
    });

    test("the first review stays, the approval is dated apart", async () => {
      await receiveOpened();

      await receiveReview("COMMENTED", commentedAt);
      const commented = await readPr();
      await receiveReview("APPROVED", approvedAt);
      const approved = await readPr();

      expect(commented.flowDates).toMatchObject({
        createdAt,
        firstReviewedAt: new Date(commentedAt),
      });
      expect(commented.flowDates?.approvedAt).toBeFalsy();
      expect(approved.flowDates).toMatchObject({
        createdAt,
        firstReviewedAt: new Date(commentedAt),
        approvedAt: new Date(approvedAt),
      });
    });

    test("changes requested end the approval", async () => {
      await receiveOpened();
      await receiveReview("APPROVED", approvedAt);

      await receiveReview("CHANGES_REQUESTED", changesRequestedAt);

      const pr = await readPr();
      expect(pr.flowDates).toMatchObject({
        firstReviewedAt: new Date(approvedAt),
      });
      expect(pr.flowDates).not.toHaveProperty("approvedAt");
      expect(pr.sentBackCount).toBe(1);
      expect(pr.reviews.reviewed).toMatchObject([
        {
          ...reviewer,
          firstSubmittedAt: new Date(approvedAt),
          submittedAt: new Date(changesRequestedAt),
        },
      ]);
    });

    test("a review whose webhook was missed is dated with the next one", async () => {
      await receiveOpened();
      reviewsOnGithub = [reviewOf("COMMENTED", commentedAt)];

      await receiveReview("APPROVED", approvedAt);

      const pr = await readPr();
      expect(pr.flowDates).toMatchObject({
        firstReviewedAt: new Date(commentedAt),
        approvedAt: new Date(approvedAt),
      });
    });

    test("a pull request first seen once reviewed has its review dates", async () => {
      reviewsOnGithub = [
        reviewOf("COMMENTED", commentedAt),
        reviewOf("APPROVED", approvedAt),
      ];

      await receive("pull_request", {
        ...pullRequestOpened.payload,
        action: "edited",
        changes: {},
      });

      const pr = await readPr();
      expect(pr.flowDates).toMatchObject({
        createdAt,
        firstReviewedAt: new Date(commentedAt),
        approvedAt: new Date(approvedAt),
      });
      expect(pr.sentBackCount).toBe(0);
      expectWeeksToAgreeWithDates(pr);
    });

    test("a document without flow dates is not given a partial one", async () => {
      await insertPrWithoutFlowDates();

      await receiveReview("APPROVED", approvedAt);

      const pr = await readPr();
      expect(pr).not.toHaveProperty("flowDates");
      expect(pr.reviews.approved).toMatchObject([{ id: reviewer.id }]);
    });
  });

  describe("the ready date", () => {
    test("reopened as a draft: not ready yet", async () => {
      await receive("pull_request", {
        ...pullRequestOpened.payload,
        pull_request: {
          ...pullRequestOpened.payload.pull_request,
          draft: true,
        },
      });

      await receive("pull_request", {
        ...pullRequestReopened.payload,
        pull_request: {
          ...pullRequestReopened.payload.pull_request,
          draft: true,
        },
      });

      const pr = await readPr();
      expect(pr.flowDates?.readyAt).toBeFalsy();
    });

    test("edited once merged: left unknown rather than set after the merge", async () => {
      await insertPrWithoutFlowDates();
      await receiveClosed(true);

      await receive("pull_request", {
        ...pullRequestClosed.payload,
        action: "edited",
        changes: {},
        pull_request: closedPullRequest(true),
      });

      const pr = await readPr();
      expect(pr.flowDates).toMatchObject({ closedAt });
      expect(pr.flowDates?.readyAt).toBeFalsy();
    });
  });

  describe("reviewflow comment edited on a pull request closed without its webhook", () => {
    const receiveReviewflowCommentEdited = (): Promise<void> =>
      receive("issue_comment", {
        action: "edited",
        issue: {
          number: 30,
          created_at: pullRequestOpened.payload.pull_request.created_at,
          closed_at: null,
          pull_request: {},
        },
        comment: {
          id: 1,
          body: "### Progress\n\n### Options:\n",
          user: { login: "reviewflow-dev[bot]", type: "Bot" },
        },
        repository: pullRequestClosed.payload.repository,
        organization: pullRequestClosed.payload.organization,
        sender: pullRequestClosed.payload.sender,
        installation: pullRequestClosed.payload.installation,
      });

    test("with flow dates: the ending week with the closing date", async () => {
      await receiveOpened();

      await receiveReviewflowCommentEdited();

      const pr = await readPr();
      expect(pr).toMatchObject({ isClosed: true, isMerged: true });
      expect(pr.flowDates).toMatchObject({ createdAt, closedAt });
      expect(weeksOf(pr)).toEqual({
        statsOpenedWeek: openedWeek,
        statsEndedWeek: endedWeek,
      });
    });

    test("without flow dates: the dates under `flowDates`, with both weeks", async () => {
      await insertPrWithoutFlowDates();

      await receiveReviewflowCommentEdited();

      const pr = await readPr();
      expect(pr).toMatchObject({ isClosed: true, isMerged: true });
      expect(pr.flowDates).toMatchObject({ createdAt, closedAt });
      expect(weeksOf(pr)).toEqual({
        statsOpenedWeek: openedWeek,
        statsEndedWeek: endedWeek,
      });
      expect(pr).not.toHaveProperty("createdAt");
      expect(pr).not.toHaveProperty("closedAt");
    });
  });
});
