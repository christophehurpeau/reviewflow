import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestOpened from "../../__fixtures__/pull_request_30.opened.json";
import type { TeamSlack } from "../../context/slack/TeamSlack.ts";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import {
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
  storedPrIdentity,
} from "../../tests/setup.ts";
import { createEmptyReviews } from "./utils/groupReviewsWithState.ts";

const postMessage = vi.hoisted(() =>
  vi.fn<TeamSlack["postMessage"]>(() => Promise.resolve(null)),
);

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve({ ...voidTeamSlack(), postMessage }),
}));

nock.disableNetConnect();

const { payload } = pullRequestOpened;
const thisBot = { id: 1001, login: "reviewflow-dev[bot]", type: "Bot" };
const reviewer = { ...payload.sender, id: 42, login: "reviewer" };
const requestedAt = new Date("2026-12-07T09:00:00Z");
const sinceRequest = new Date("2026-12-07T10:00:00Z");
const beforeRequest = new Date("2026-12-01T10:00:00Z");

describe("review request removed", (): void => {
  let probot: Probot;
  const findOnePr = vi.fn();
  const partialUpdateOnePr = vi.fn();

  const receiveRemoval = async (
    sender: object,
    reviewDeclines: Record<number, Date> | undefined,
  ): Promise<void> => {
    findOnePr.mockResolvedValue({
      ...storedPrIdentity,
      commentId: 1,
      reviews: {
        ...createEmptyReviews(),
        reviewRequested: [
          { id: reviewer.id, login: reviewer.login, requestedAt },
        ],
      },
      reviewDeclines,
      assignees: [],
    });
    await probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        action: "review_request_removed",
        pull_request: payload.pull_request,
        requested_reviewer: reviewer,
        repository: payload.repository,
        organization: payload.organization,
        installation: payload.installation,
        sender,
      } as any,
    });
  };

  beforeEach(async () => {
    nock.cleanAll();
    vi.clearAllMocks();
    probot = await initializeProbotApp({
      prs: { findOne: findOnePr, partialUpdateOne: partialUpdateOnePr },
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
      .reply(200, payload.pull_request)
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/(reviews|requested_reviewers)/)
      .reply(200, [])
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, {})
      .delete(/.*/)
      .reply(200, {});
  });

  const clearDecline = { $unset: { "reviewDeclines.42": true } };

  test("does not tell a reviewer of the request they declined", async () => {
    await receiveRemoval(thisBot, { 42: sinceRequest });

    expect(postMessage).not.toHaveBeenCalled();
    expect(partialUpdateOnePr).toHaveBeenCalledWith(
      expect.anything(),
      clearDecline,
    );
  });

  test.each([
    ["someone, its decline still pending", payload.sender, sinceRequest],
    ["reviewflow, after a decline of an earlier one", thisBot, beforeRequest],
    ["reviewflow, without a decline", thisBot, undefined],
  ])(
    "tells a reviewer of a request removed by %s",
    async (_name, sender, declinedAt) => {
      await receiveRemoval(sender, declinedAt && { 42: declinedAt });

      expect(postMessage).toHaveBeenCalledExactlyOnceWith(
        "pr-review",
        expect.objectContaining({ id: 42 }),
        { text: expect.stringContaining("removed the request for") },
        undefined,
      );
    },
  );
});
