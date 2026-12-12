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
import { createAwaitingHumanReviewBody } from "./actions/utils/autoApproval.ts";
import { createEmptyReviews } from "./utils/groupReviewsWithState.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

const botUser = { id: 1001, login: "reviewflow-dev[bot]", type: "Bot" };
const awaitingHumanReviewBody = createAwaitingHumanReviewBody(
  "the `risk: low` label was removed",
);

describe("review dismissed", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  const findOnePr = vi.fn();
  const createReview = vi.fn();

  const receiveBotReviewDismissed = (body: string | null) =>
    probot.receive({
      id: "1",
      name: "pull_request_review",
      payload: {
        action: "dismissed",
        pull_request: pullRequestOpened.payload.pull_request,
        repository: pullRequestOpened.payload.repository,
        organization: pullRequestOpened.payload.organization,
        installation: pullRequestOpened.payload.installation,
        sender: pullRequestOpened.payload.sender,
        review: {
          id: 5,
          user: botUser,
          state: "dismissed",
          body,
          html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
        },
      } as any,
    });

  const mockBotReview = (body: string | null) => {
    nock("https://api.github.com")
      .persist()
      .get(/\/pulls\/30\/reviews/)
      .reply(200, [
        {
          id: 5,
          user: botUser,
          state: "DISMISSED",
          body,
          submitted_at: "2026-12-01T00:00:00Z",
        },
      ]);
  };

  beforeEach(async () => {
    nock.cleanAll();
    partialUpdateOnePr.mockClear();
    createReview.mockClear();
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: {
        ...createEmptyReviews(),
        changesRequested: [{ id: botUser.id, login: botUser.login }],
      },
      assignees: [],
    });
    probot = await initializeProbotApp({
      prs: { findOne: findOnePr, partialUpdateOne: partialUpdateOnePr },
      orgMembers: { findOne: () => Promise.resolve(undefined) },
    });
    mockAccessToken();
    mockLabels();
    nock("https://api.github.com")
      .persist()
      // nock runs this matcher on every POST, not only the ones on this path
      .post(/\/pulls\/30\/reviews$/, (requestBody: unknown) => {
        if (
          typeof requestBody === "object" &&
          requestBody !== null &&
          "event" in requestBody
        ) {
          createReview(requestBody);
        }
        return true;
      })
      .reply(200, {})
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

  test("refreshes the stored reviews without asking again when a person dismisses the wait for a human review", async () => {
    mockBotReview(awaitingHumanReviewBody);

    await receiveBotReviewDismissed(awaitingHumanReviewBody);

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        reviews: expect.objectContaining({ changesRequested: [] }),
      }),
    });
    expect(createReview).not.toHaveBeenCalled();
  });

  test("requests a human review once its approval is dismissed and no longer holds", async () => {
    mockBotReview(null);

    await receiveBotReviewDismissed(null);

    expect(createReview).toHaveBeenCalledWith(
      expect.objectContaining({ event: "REQUEST_CHANGES" }),
    );
  });
  test("refreshes the stored reviews once it dismissed its approval for a human one", async () => {
    const humanUser = { id: 2002, login: "human", type: "User" };
    nock("https://api.github.com")
      .persist()
      .get(/\/pulls\/30\/reviews/)
      .reply(200, [
        {
          id: 5,
          user: botUser,
          state: "DISMISSED",
          body: null,
          submitted_at: "2026-12-01T00:00:00Z",
        },
        {
          id: 6,
          user: humanUser,
          state: "APPROVED",
          author_association: "MEMBER",
          body: null,
          submitted_at: "2026-12-02T00:00:00Z",
        },
      ])
      .get(/\/collaborators\/human\/permission/)
      .reply(200, { permission: "write" });

    await receiveBotReviewDismissed(null);

    expect(createReview).not.toHaveBeenCalled();
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        reviews: expect.objectContaining({
          approved: [expect.objectContaining({ id: humanUser.id })],
        }),
      }),
    });
  });
});
