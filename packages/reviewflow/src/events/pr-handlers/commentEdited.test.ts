import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestEdited from "../../__fixtures__/pull_request_30.edited.json";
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

const { repository, organization, sender, installation } =
  pullRequestEdited.payload;
const pullRequest = pullRequestEdited.payload.pull_request;

const createCommentBody = (isRefreshTicked: boolean): string =>
  `<!-- reviewflow-options -->\n**Actions**\n\n- [${
    isRefreshTicked ? "x" : " "
  }] <!-- reviewflow-updateChecks -->Refresh\n`;

const ciStatus = { context: "ci/test", description: null, target_url: null };

describe("refresh of the checks asked in the comment", (): void => {
  let probot: Probot;
  let currentCommentBody: string;
  const partialUpdateOnePr = vi.fn();

  const refreshedChecks = {
    $set: expect.objectContaining({
      statusesConclusion: { "ci/test": { ...ciStatus, state: "success" } },
    }),
  };

  const receiveCommentEdited = (previousBody: string): Promise<void> =>
    probot.receive({
      id: "1",
      name: "issue_comment",
      payload: {
        action: "edited",
        issue: { ...pullRequest, pull_request: { url: pullRequest.url } },
        comment: {
          id: 1,
          body: createCommentBody(true),
          user: { id: 1, login: "reviewflow-dev[bot]", type: "Bot" },
        },
        changes: { body: { from: previousBody } },
        repository,
        organization,
        sender,
        installation,
      } as any,
    });

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    probot = await initializeProbotApp({
      prs: {
        findOne: () =>
          Promise.resolve({
            ...storedPrIdentity,
            commentId: 1,
            headSha: pullRequest.head.sha,
            reviews: createEmptyReviews(),
            assignees: [],
            unresolvedThreads: [],
            checksConclusion: {},
            statusesConclusion: {
              "ci/test": { ...ciStatus, state: "pending" },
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
      .reply(200, () => ({ id: 1, body: currentCommentBody }))
      .get(/\/check-runs/)
      .reply(200, { check_runs: [] })
      .get(/\/status/)
      .reply(200, { statuses: [{ ...ciStatus, state: "success" }] })
      .get(/\/pulls\/30$/)
      .reply(200, pullRequest)
      .get(/\/(commits|requested_reviewers|reviews)/)
      .reply(200, [])
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, {})
      .delete(/.*/)
      .reply(200, []);
  });

  test("is done when another event unticked it before", async () => {
    currentCommentBody = createCommentBody(false);

    await receiveCommentEdited(createCommentBody(false));

    expect(partialUpdateOnePr).toHaveBeenCalledWith(
      expect.anything(),
      refreshedChecks,
    );
  });

  test("is not done again by a later edit of the comment", async () => {
    currentCommentBody = createCommentBody(false);

    await receiveCommentEdited(createCommentBody(true));

    expect(partialUpdateOnePr).not.toHaveBeenCalledWith(
      expect.anything(),
      refreshedChecks,
    );
  });
});
