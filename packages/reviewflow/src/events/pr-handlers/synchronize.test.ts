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

describe("synchronize", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  let reviews: unknown[];
  let postedPaths: string[];
  let postedStatusContexts: string[];

  const headSha = pullRequestOpened.payload.pull_request.head.sha;

  const receiveSynchronize = (): Promise<void> =>
    probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        ...pullRequestOpened.payload,
        action: "synchronize",
        before: "0".repeat(40),
        after: headSha,
      } as any,
    });

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    reviews = [];
    postedPaths = [];
    postedStatusContexts = [];
    probot = await initializeProbotApp({
      prs: {
        findOne: () =>
          Promise.resolve({
            ...storedPrIdentity,
            commentId: 1,
            reviews: createEmptyReviews(),
            assignees: [],
            unresolvedThreads: [],
            flowDates: {
              createdAt: new Date("2021-11-10T16:18:08Z"),
              openedAt: new Date("2021-11-10T16:18:08Z"),
            },
          }),
        partialUpdateOne: partialUpdateOnePr,
      },
    });
    mockAccessToken();
    mockLabels();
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
      .get(/\/requested_reviewers/)
      .reply(200, [])
      .get(/\/reviews/)
      .reply(200, () => reviews);
    nock("https://api.github.com")
      .persist()
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, async (request: Request) => {
        const { pathname } = new URL(request.url);
        postedPaths.push(pathname);
        if (pathname.endsWith(`/statuses/${headSha}`)) {
          const { context } = (await request.json()) as { context: string };
          postedStatusContexts.push(context);
        }
        return {};
      });
    nock("https://api.github.com").persist().delete(/.*/).reply(200, {});
  });

  test("stores the receipt time of a push", async () => {
    await receiveSynchronize();

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        "flowDates.lastPushedAt": expect.any(Date),
      }),
    });
  });

  describe("status of the new head", () => {
    test("is set from the steps of the pull request", async () => {
      await receiveSynchronize();

      expect(postedStatusContexts).toContain("reviewflow-dev");
    });

    test("is left to the event of the bot's review once its automatic approval is withdrawn", async () => {
      reviews = [
        {
          id: 1,
          user: { id: 1, login: "reviewflow-dev[bot]", type: "Bot" },
          state: "APPROVED",
          submitted_at: "2021-11-10T16:20:00Z",
        },
      ];

      await receiveSynchronize();

      expect(postedPaths).toContainEqual(
        expect.stringMatching(/\/pulls\/30\/reviews$/),
      );
      expect(postedStatusContexts).not.toContain("reviewflow-dev");
    });
  });
});
