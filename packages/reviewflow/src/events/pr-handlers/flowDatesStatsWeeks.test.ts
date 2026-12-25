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
      .get(/\/(reviews|requested_reviewers)/)
      .reply(200, []);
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
