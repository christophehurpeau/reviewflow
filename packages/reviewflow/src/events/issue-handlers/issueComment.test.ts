import { beforeEach, describe, expect, test, vi } from "vitest";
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
const commenter = { id: 42, login: "commenter", type: "User" };
const mentioned = { id: 11, login: "mentioned", type: "User" };
const optedOut = { id: 12, login: "opted-out", type: "User" };
const members = [commenter, mentioned, optedOut];

const issueUrl = "https://github.com/reviewflow/reviewflow-test/issues/31";
const commentUrl = `${issueUrl}#issuecomment-7`;

describe("issue comment", (): void => {
  let probot: Probot;
  let slackCalls: { method: string; body: Record<string, string> }[];
  const slackSentMessages = {
    insertOne: vi.fn(),
    findAll: vi.fn(),
    partialUpdateMany: vi.fn(),
    deleteMany: vi.fn(),
  };

  const receiveComment = (
    action: "created" | "deleted" | "edited",
    body: string,
    { user = commenter, issue = {} }: { user?: object; issue?: object } = {},
  ) =>
    probot.receive({
      id: "1",
      name: "issue_comment",
      payload: {
        ...eventBase,
        action,
        issue: {
          number: 31,
          title: "Crash <on> start",
          html_url: issueUrl,
          user: commenter,
          state: "open",
          labels: [],
          ...issue,
        },
        comment: { id: 7, user, body, html_url: commentUrl },
        sender: user,
      } as any,
    });

  beforeEach(async () => {
    nock.cleanAll();
    slackCalls = [];
    for (const mock of Object.values(slackSentMessages)) {
      mock.mockReset().mockResolvedValue(undefined);
    }
    slackSentMessages.findAll.mockResolvedValue([]);
    for (const { id } of members) {
      nock("https://slack.com")
        .persist()
        .post("/api/conversations.open", { users: `U${id}` })
        .reply(200, { ok: true, channel: { id: `DU${id}` } });
    }
    nock("https://slack.com")
      .persist()
      .post(/\/api\/chat\./)
      .reply(200, async (request: Request) => {
        slackCalls.push({
          method: new URL(request.url).pathname.replace("/api/", ""),
          body: Object.fromEntries(new URLSearchParams(await request.text())),
        });
        return { ok: true, ts: "1.1", channel: "DU11" };
      });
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
      orgMembers: {
        findAll: () =>
          Promise.resolve(
            members.map((user) => ({
              user,
              slack: { id: `U${user.id}` },
              teams: [],
            })),
          ),
      },
      users: {
        findAll: ({ login }: { login: { $in: string[] } }) =>
          Promise.resolve(
            members
              .filter((user) => login.$in.includes(user.login))
              .map(({ id, ...user }) => ({ _id: id, ...user })),
          ),
      },
      userDmSettings: {
        findOne: (criteria: object) =>
          Promise.resolve(
            Object.values(criteria).includes(optedOut.id)
              ? { settings: { "issue-comment-mention": false } }
              : undefined,
          ),
      },
      slackSentMessages,
    });
    mockAccessToken();
    mockLabels();
  });

  test("tells the mentioned users, except the commenter and who turned the setting off", async () => {
    await receiveComment("created", "@mentioned @opted-out @commenter look");

    expect(slackCalls).toHaveLength(1);
    expect(slackCalls[0]).toMatchObject({
      method: "chat.postMessage",
      body: {
        channel: "DU11",
        text: `:speech_balloon: <@U42> <${commentUrl}|mentioned you> in issue <${issueUrl}|reviewflow/reviewflow-test#31>\n> Crash &lt;on&gt; start`,
      },
    });
    expect(slackSentMessages.insertOne).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "issue-comment",
        typeId: 7,
        sentTo: [{ ts: "1.1", channel: "DU11", user: mentioned }],
      }),
    );
  });

  test.each([
    ["a comment without mention", "Looks good", {}],
    [
      "a comment of this bot",
      "@mentioned look",
      {
        user: {
          id: 1,
          login: `${process.env.REVIEWFLOW_NAME}[bot]`,
          type: "Bot",
        },
      },
    ],
  ])("sends nothing for %s", async (_, body, options) => {
    await receiveComment("created", body, options);

    expect(slackCalls).toEqual([]);
    expect(slackSentMessages.insertOne).not.toHaveBeenCalled();
  });

  test("leaves the comments of a pull request to its own handler", async () => {
    nock("https://api.github.com")
      .persist()
      .get(/\/issues\/comments\/1/)
      .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
      .get(/\/pulls\/30$/)
      .reply(200, { ...pullRequest, assignees: [], requested_reviewers: [] })
      .get(/\/pulls\/30\/reviews/)
      .reply(200, []);

    await receiveComment("created", "@mentioned look", {
      issue: {
        number: pullRequest.number,
        title: pullRequest.title,
        user: pullRequest.user,
        pull_request: {
          url: pullRequest.url,
          html_url: pullRequest.html_url,
        },
      },
    });

    expect(slackCalls).toHaveLength(1);
    expect(slackCalls[0]!.body.text).toContain("|commented> on");
  });

  describe("once sent", () => {
    beforeEach(() => {
      slackSentMessages.findAll.mockResolvedValue([
        {
          type: "issue-comment",
          typeId: 7,
          message: { text: "sent" },
          sentTo: [{ ts: "1.1", channel: "DU11", user: mentioned }],
        },
      ]);
    });

    test("updates the message when the comment is edited", async () => {
      await receiveComment("edited", "@mentioned fixed");

      expect(slackCalls).toHaveLength(1);
      expect(slackCalls[0]).toMatchObject({
        method: "chat.update",
        body: { channel: "DU11", ts: "1.1", text: "sent" },
      });
      expect(slackCalls[0]!.body.attachments).toContain("fixed");
    });

    test("deletes the message when the comment is deleted", async () => {
      await receiveComment("deleted", "@mentioned look");

      expect(slackCalls).toMatchObject([
        { method: "chat.delete", body: { channel: "DU11", ts: "1.1" } },
      ]);
      expect(slackSentMessages.deleteMany).toHaveBeenCalledOnce();
    });
  });
});
