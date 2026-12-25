import { beforeEach, describe, expect, test } from "vitest";
import type { Probot } from "probot";
import pullRequestOpened from "../../__fixtures__/pull_request_30.opened.json";
import {
  fixturesInstallationId,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
} from "../../tests/setup.ts";

nock.disableNetConnect();

const { pull_request: pullRequest, ...eventBase } = pullRequestOpened.payload;
const owner = pullRequest.user;
const assignee = { id: 11, login: "assignee", type: "User" };
const reviewer = { id: 12, login: "reviewer", type: "User" };
const commenter = { id: 42, login: "commenter", type: "User" };

const orgMembers = [
  { user: owner, slack: { id: "UOWNER" }, teams: [] },
  { user: assignee, slack: { id: "UASSIGNEE" }, teams: [] },
  { user: reviewer, slack: { id: "UREVIEWER" }, teams: [] },
  { user: commenter, slack: { id: "UCOMMENTER" }, teams: [] },
];

const commentUrl = `${pullRequest.html_url}#issuecomment-7`;
const prLink = `<${pullRequest.html_url}|reviewflow/reviewflow-test#30>`;

describe("comment created", (): void => {
  let probot: Probot;
  /** by direct message channel, `D` followed by the slack id of the member */
  let slackTexts: Record<string, string>;

  const receiveComment = (user: { id: number; login: string; type: string }) =>
    probot.receive({
      id: "1",
      name: "issue_comment",
      payload: {
        ...eventBase,
        action: "created",
        issue: {
          number: pullRequest.number,
          title: pullRequest.title,
          user: owner,
          state: pullRequest.state,
          labels: [],
          pull_request: {
            url: pullRequest.url,
            html_url: pullRequest.html_url,
          },
        },
        comment: {
          id: 7,
          user,
          body: "Looks good",
          html_url: commentUrl,
          created_at: "2026-10-18T10:00:00Z",
          updated_at: "2026-10-18T10:00:00Z",
        },
        sender: user,
      } as any,
    });

  beforeEach(async () => {
    nock.cleanAll();
    slackTexts = {};
    for (const { slack } of orgMembers) {
      nock("https://slack.com")
        .persist()
        .post("/api/conversations.open", { users: slack.id })
        .reply(200, { ok: true, channel: { id: `D${slack.id}` } });
    }
    nock("https://slack.com")
      .persist()
      .post("/api/chat.postMessage", (body: Record<string, string>) => {
        // nock runs this matcher on every POST, not only the ones on this path
        if (body.channel) slackTexts[body.channel] = body.text!;
        return true;
      })
      .reply(200, { ok: true, ts: "1.1", channel: "D1" });
    probot = await initializeProbotApp({
      orgs: {
        findByKey: () =>
          Promise.resolve({
            _id: 1,
            login: "reviewflow",
            installationId: fixturesInstallationId,
            slackToken: "xoxb-test",
          }),
      },
      orgMembers: { findAll: () => Promise.resolve(orgMembers) },
      userDmSettings: { findOne: () => Promise.resolve(undefined) },
    });
    mockAccessToken();
    mockLabels();
    nock("https://api.github.com")
      .persist()
      .get(/\/issues\/comments\/1/)
      .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
      .get(/\/pulls\/30$/)
      .reply(200, {
        ...pullRequest,
        assignees: [owner, assignee],
        requested_reviewers: [reviewer],
      })
      .get(/\/pulls\/30\/reviews/)
      .reply(200, []);
  });

  test("tells the owner, the assignees and the reviewers whose pull request it is", async () => {
    await receiveComment(commenter);

    const start = `:speech_balloon: <@UCOMMENTER> <${commentUrl}|commented> on`;
    expect(slackTexts).toEqual({
      DUOWNER: `${start} your PR ${prLink}`,
      DUASSIGNEE: `${start} <@UOWNER>'s PR you're assigned to ${prLink}`,
      DUREVIEWER: `${start} <@UOWNER>'s PR ${prLink}`,
    });
  });

  test("tells the assignees and the reviewers when the owner comments their own pull request", async () => {
    await receiveComment(owner);

    const start = `:speech_balloon: <@UOWNER> <${commentUrl}|commented> on`;
    expect(slackTexts).toEqual({
      DUASSIGNEE: `${start} their own PR you're assigned to ${prLink}`,
      DUREVIEWER: `${start} their own PR ${prLink}`,
    });
  });
});
