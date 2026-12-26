import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestClosed from "../../__fixtures__/pull_request.closed.json";
import pullRequestReopened from "../../__fixtures__/pull_request.reopened.json";
import {
  fixturesAccountOptions,
  fixturesInstallationId,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
} from "../../tests/setup.ts";

nock.disableNetConnect();

describe("closed and reopened", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  const comments: string[] = [];
  const slackPostedMessages: Record<string, string>[] = [];
  const hotfixLabel = ":rotating_light: hotfix";
  const optionsWithHotfixRule = {
    ...fixturesAccountOptions,
    approveOnLabel: [
      {
        labelNames: [hotfixLabel],
        repositories: [{ id: 167_861_157, name: "reviewflow-test" }],
        slackChannelOnMerge: "C0123ABCD",
      },
    ],
  };

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    slackPostedMessages.length = 0;
    comments.length = 0;
    nock("https://slack.com")
      .persist()
      .post("/api/chat.postMessage", (body: Record<string, string>) => {
        slackPostedMessages.push(body);
        return true;
      })
      .reply(200, { ok: true, ts: "1.1", channel: "C0123ABCD" });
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
      prs: { partialUpdateOne: partialUpdateOnePr },
      userDmSettings: { findOne: () => Promise.resolve(undefined) },
      accountOptions: {
        findByKey: (id: number) =>
          Promise.resolve({
            _id: id,
            accountType: "Organization",
            options: optionsWithHotfixRule,
          }),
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
      .get(/\/pulls\/30$/)
      .reply(200, pullRequestReopened.payload.pull_request)
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/(reviews|requested_reviewers)/)
      .reply(200, []);
    nock("https://api.github.com")
      .persist()
      .patch(/\/issues\/comments\/1$/)
      .reply(200, async (request: Request) => {
        const comment = (await request.json()) as { body: string };
        comments.push(comment.body);
        return comment;
      })
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, {});
    nock("https://api.github.com").persist().delete(/.*/).reply(200, {});
  });

  test.each([true, false])("stores merged=%s on close", async (merged) => {
    await probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        ...pullRequestClosed.payload,
        pull_request: { ...pullRequestClosed.payload.pull_request, merged },
      } as any,
    });

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        isClosed: true,
        isMerged: merged,
        reviewState: "none",
      }),
    });
  });

  const receiveClosed = (
    merged: boolean,
    labelNames: string[],
    sender: { id: number; login: string } = pullRequestClosed.payload.sender,
  ) =>
    probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        ...pullRequestClosed.payload,
        sender: { ...pullRequestClosed.payload.sender, ...sender },
        pull_request: {
          ...pullRequestClosed.payload.pull_request,
          merged,
          labels: labelNames.map((name) => ({ name, color: "ededed" })),
        },
      } as any,
    });

  test("posts in the channel of the rule when a pull request with its label is merged", async () => {
    await receiveClosed(true, [hotfixLabel]);

    expect(slackPostedMessages).toHaveLength(1);
    expect(slackPostedMessages[0]).toMatchObject({
      channel: "C0123ABCD",
      text: expect.stringContaining(`with the label ${hotfixLabel}`),
    });
  });

  test("says the pull request is their own when its author merges it", async () => {
    await receiveClosed(true, [hotfixLabel]);

    expect(slackPostedMessages[0]!.text).toContain(" merged their own PR ");
  });

  test("names the author when someone else merges the pull request", async () => {
    await receiveClosed(true, [hotfixLabel], { id: 1, login: "someone-else" });

    expect(slackPostedMessages[0]!.text).toMatch(
      /someone-else.* merged .*christophehurpeau.*'s PR /,
    );
  });

  test("posts nothing when a pull request with the label is closed without merge", async () => {
    await receiveClosed(false, [hotfixLabel]);

    expect(slackPostedMessages).toEqual([]);
  });

  test("posts nothing when a merged pull request has not the label", async () => {
    await receiveClosed(true, ["bug"]);

    expect(slackPostedMessages).toEqual([]);
  });

  test.each([true, false])(
    "leaves nothing to tick in the comment when closed with merged=%s",
    async (merged) => {
      await receiveClosed(merged, []);

      expect(comments).toHaveLength(1);
      expect(comments[0]).toContain("<!-- reviewflow-autoMerge:off -->");
      expect(comments[0]).not.toMatch(/\[[ x]\]|\*\*Actions\*\*/);
    },
  );

  test("gives the options and actions back on reopen", async () => {
    await probot.receive({
      id: "1",
      name: "pull_request",
      payload: pullRequestReopened.payload as any,
    });

    expect(comments.at(-1)).toContain("- [ ] <!-- reviewflow-autoMerge -->");
    expect(comments.at(-1)).toContain("**Actions**");
  });

  test("resets merged on reopen", async () => {
    await probot.receive({
      id: "1",
      name: "pull_request",
      payload: pullRequestReopened.payload as any,
    });

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({ isMerged: false }),
      $unset: {},
    });
  });
});
