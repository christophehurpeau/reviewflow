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

describe("edited, on a head whose push was not processed", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  const { pull_request: pullRequest } = pullRequestEdited.payload;
  const headSha = pullRequest.head.sha;
  const autoMergeLabel = {
    id: 1_285_313_520,
    name: ":vertical_traffic_light: automerge",
  };
  const automergeLabelPath = `/repos/reviewflow/reviewflow-test/issues/30/labels/${autoMergeLabel.name}`;
  let processedHeadSha: string | undefined;
  let fetchedPr: Record<string, unknown>;
  let permission: string;
  let deletedPaths: string[];
  let postedComments: string[];

  const forkPullRequest = {
    ...pullRequest,
    labels: [autoMergeLabel],
    head: {
      ...pullRequest.head,
      repo: {
        ...pullRequest.head.repo,
        full_name: "fork-contributor/reviewflow-test",
      },
    },
  };

  const receiveEdited = (payload: object = {}): Promise<void> =>
    probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        ...pullRequestEdited.payload,
        pull_request: fetchedPr,
        ...payload,
      },
    } as any);

  const expectHeadProcessed = (): void => {
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({ headSha }),
    });
  };

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    processedHeadSha = "0".repeat(40);
    fetchedPr = pullRequest;
    permission = "write";
    deletedPaths = [];
    postedComments = [];
    probot = await initializeProbotApp({
      prs: {
        findOne: () =>
          Promise.resolve({
            ...storedPrIdentity,
            commentId: 1,
            headSha: processedHeadSha,
            checksConclusion: {},
            statusesConclusion: {},
            reviews: createEmptyReviews(),
            autoMergeRequestedBy: { id: 302_891, login: "christophehurpeau" },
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
      .get(/\/collaborators\/.*\/permission$/)
      .reply(200, () => ({ permission }))
      .get(/\/check-runs/)
      .reply(200, { check_runs: [] })
      .get(/\/status/)
      .reply(200, { statuses: [] })
      .get(/\/pulls\/30$/)
      .reply(200, () => fetchedPr)
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/requested_reviewers/)
      .reply(200, [])
      .get(/\/reviews/)
      .reply(200, []);
    nock("https://api.github.com")
      .persist()
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/.*/)
      .reply(200, async (request: Request) => {
        const { pathname } = new URL(request.url);
        if (pathname.endsWith("/issues/30/comments")) {
          const { body } = (await request.json()) as { body: string };
          postedComments.push(body);
        }
        return {};
      });
    nock("https://api.github.com")
      .persist()
      .delete(/.*/)
      .reply(200, (request: Request) => {
        deletedPaths.push(decodeURIComponent(new URL(request.url).pathname));
        return [];
      });
  });

  test("is processed as a push when the pull request is edited", async () => {
    await receiveEdited();

    expectHeadProcessed();
  });

  test("ends the automerge request of a fork, whose pusher is unknown", async () => {
    fetchedPr = forkPullRequest;

    await receiveEdited();

    expect(deletedPaths).toContain(automergeLabelPath);
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $unset: { autoMergeRequestedBy: true },
    });
    expect(postedComments).toContainEqual(
      expect.stringContaining("without reviewflow knowing who pushed"),
    );
    expectHeadProcessed();
  });

  test("records the head of a pull request reviewflow never processed, without ending a fork's automerge request", async () => {
    processedHeadSha = undefined;
    fetchedPr = forkPullRequest;

    await receiveEdited();

    expectHeadProcessed();
    expect(deletedPaths).not.toContain(automergeLabelPath);
    expect(postedComments).not.toContainEqual(
      expect.stringContaining("without reviewflow knowing who pushed"),
    );
  });

  test("is not processed again once processed", async () => {
    processedHeadSha = headSha;
    fetchedPr = forkPullRequest;

    await receiveEdited();

    expect(deletedPaths).not.toContain(automergeLabelPath);
    expect(partialUpdateOnePr).not.toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({ headSha }),
    });
  });

  test("is processed as a push when the pull request is reopened", async () => {
    fetchedPr = { ...forkPullRequest, state: "open" };

    await receiveEdited({ action: "reopened", changes: undefined });

    expectHeadProcessed();
    expect(deletedPaths).toContain(automergeLabelPath);
  });

  test("is processed as a push when it moved since the event of a pull request never processed", async () => {
    processedHeadSha = undefined;
    fetchedPr = forkPullRequest;

    await receiveEdited({
      pull_request: {
        ...forkPullRequest,
        head: { ...forkPullRequest.head, sha: "1".repeat(40) },
      },
    });

    expectHeadProcessed();
    expect(deletedPaths).toContain(automergeLabelPath);
  });

  describe("when its base branch changed", () => {
    const changes = { base: { ref: { from: "main" }, sha: { from: "abc" } } };

    beforeEach(() => {
      processedHeadSha = headSha;
      fetchedPr = {
        ...pullRequest,
        labels: [autoMergeLabel],
        base: { ...pullRequest.base, ref: "release" },
      };
    });

    test("ends the automerge request without write access, on a branch of the repository too", async () => {
      permission = "read";

      await receiveEdited({ changes });

      expect(deletedPaths).toContain(automergeLabelPath);
      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $unset: { autoMergeRequestedBy: true },
      });
    });

    test("moves the automerge request to the new base with write access", async () => {
      await receiveEdited({ changes });

      expect(deletedPaths).not.toContain(automergeLabelPath);
      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $set: {
          autoMergeRequestedBy: {
            id: 302_891,
            login: "christophehurpeau",
            baseRef: "release",
          },
        },
      });
    });
  });
});
