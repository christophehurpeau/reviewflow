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

const { updateHome, updateMessage } = vi.hoisted(() => ({
  updateHome: vi.fn<TeamSlack["updateHome"]>(),
  updateMessage: vi.fn<TeamSlack["updateMessage"]>(() => Promise.resolve(null)),
}));

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () =>
    Promise.resolve({ ...voidTeamSlack(), updateHome, updateMessage }),
}));

nock.disableNetConnect();

describe("synchronize", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();
  let reviews: unknown[];
  let postedPaths: string[];
  let postedStatusContexts: string[];
  let deletedPaths: string[];
  let autoMergeRequestedBy: { id: number; login: string } | undefined;
  let storedPr: Record<string, unknown>;
  let prOnPreviousHead: object | undefined;
  let fetchedPr: Record<string, unknown>;
  let mergedPaths: string[];
  let ciStates: string[];
  let postedStatusDescriptions: string[];
  let sentMessages: unknown[];

  const headSha = pullRequestOpened.payload.pull_request.head.sha;
  const autoMergeLabel = {
    id: 1_285_313_520,
    name: ":vertical_traffic_light: automerge",
  };
  const ciStatus = {
    context: "ci/test",
    description: null,
    target_url: null,
  };
  const maintainer = { id: 302_891, login: "christophehurpeau" };
  const forkContributor = { id: 1001, login: "fork-contributor", type: "User" };

  interface ReceiveSynchronizeOptions {
    sender?: Record<string, unknown>;
    headRepoFullName?: string;
    labels?: unknown[];
  }

  const receiveSynchronize = ({
    sender = pullRequestOpened.payload.sender,
    headRepoFullName = pullRequestOpened.payload.pull_request.head.repo
      .full_name,
    labels = pullRequestOpened.payload.pull_request.labels,
  }: ReceiveSynchronizeOptions = {}): Promise<void> => {
    const { pull_request: pullRequest } = pullRequestOpened.payload;
    return probot.receive({
      id: "1",
      name: "pull_request",
      payload: {
        ...pullRequestOpened.payload,
        action: "synchronize",
        before: "0".repeat(40),
        after: headSha,
        sender,
        pull_request: {
          ...pullRequest,
          labels,
          head: {
            ...pullRequest.head,
            repo: { ...pullRequest.head.repo, full_name: headRepoFullName },
          },
        },
      } as any,
    });
  };

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    reviews = [];
    postedPaths = [];
    postedStatusContexts = [];
    deletedPaths = [];
    autoMergeRequestedBy = undefined;
    storedPr = {};
    prOnPreviousHead = undefined;
    fetchedPr = pullRequestOpened.payload.pull_request;
    mergedPaths = [];
    ciStates = [];
    postedStatusDescriptions = [];
    sentMessages = [];
    updateMessage.mockClear();
    updateHome.mockClear();
    probot = await initializeProbotApp({
      slackSentMessages: {
        findAll: ({ type }: { type: string }) =>
          Promise.resolve(type === "review-submitted" ? sentMessages : []),
        partialUpdateOne: () => Promise.resolve(),
      },
      prs: {
        findOne: ({ headSha: sharedHeadSha }: { headSha?: string }) =>
          Promise.resolve(
            sharedHeadSha
              ? prOnPreviousHead
              : {
                  ...storedPrIdentity,
                  commentId: 1,
                  reviews: createEmptyReviews(),
                  autoMergeRequestedBy,
                  ...storedPr,
                  assignees: [],
                  unresolvedThreads: [],
                  flowDates: {
                    createdAt: new Date("2021-11-10T16:18:08Z"),
                    openedAt: new Date("2021-11-10T16:18:08Z"),
                  },
                },
          ),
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
      .reply(200, () => {
        const state = ciStates.length > 1 ? ciStates.shift() : ciStates[0];
        return { statuses: state ? [{ ...ciStatus, state }] : [] };
      })
      .get(/\/pulls\/30$/)
      .reply(200, () => fetchedPr)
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
          const { context, description } = (await request.json()) as {
            context: string;
            description: string;
          };
          postedStatusContexts.push(context);
          if (context === "reviewflow-dev") {
            postedStatusDescriptions.push(description);
          }
        }
        return {};
      });
    nock("https://api.github.com")
      .persist()
      .put(/\/pulls\/30\/merge$/)
      .reply(200, (request: Request) => {
        mergedPaths.push(new URL(request.url).pathname);
        return { merged: true };
      });
    nock("https://api.github.com")
      .persist()
      .delete(/.*/)
      .reply(200, (request: Request) => {
        deletedPaths.push(decodeURIComponent(new URL(request.url).pathname));
        return [];
      });
  });

  test("stores the receipt time of a push", async () => {
    await receiveSynchronize();

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        "flowDates.lastPushedAt": expect.any(Date),
      }),
    });
  });

  describe("status of the previous head", () => {
    const countClosedStatuses = (): number =>
      postedPaths.filter(
        (path) => path.includes("/statuses/") && !path.endsWith(headSha),
      ).length;

    beforeEach(() => {
      storedPr = {
        flowStatus: { type: "pending", title: "Awaiting", summary: "" },
      };
    });

    test("is closed", async () => {
      await receiveSynchronize();

      expect(countClosedStatuses()).toBeGreaterThan(0);
    });

    test("is left as is while another pull request has this head", async () => {
      prOnPreviousHead = { _id: "other" };

      await receiveSynchronize();

      expect(countClosedStatuses()).toBe(0);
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

  describe("automerge request", () => {
    const automergeLabelPath = `/repos/reviewflow/reviewflow-test/issues/30/labels/${autoMergeLabel.name}`;

    const mockPermission = (permission: string): void => {
      nock("https://api.github.com")
        .get(
          `/repos/reviewflow/reviewflow-test/collaborators/${forkContributor.login}/permission`,
        )
        .reply(200, { permission });
    };

    beforeEach(() => {
      autoMergeRequestedBy = maintainer;
    });

    test("ends when someone without write access pushes to a fork", async () => {
      mockPermission("read");

      await receiveSynchronize({
        sender: forkContributor,
        headRepoFullName: `${forkContributor.login}/reviewflow-test`,
        labels: [autoMergeLabel],
      });

      expect(deletedPaths).toContain(automergeLabelPath);
      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $unset: { autoMergeRequestedBy: true },
      });
      expect(postedPaths).toContain(
        "/repos/reviewflow/reviewflow-test/issues/30/comments",
      );
    });

    test("stays when someone with write access pushes to a fork", async () => {
      mockPermission("write");

      await receiveSynchronize({
        sender: forkContributor,
        headRepoFullName: `${forkContributor.login}/reviewflow-test`,
        labels: [autoMergeLabel],
      });

      expect(deletedPaths).not.toContain(automergeLabelPath);
      expect(partialUpdateOnePr).not.toHaveBeenCalledWith(expect.anything(), {
        $unset: { autoMergeRequestedBy: true },
      });
    });

    test("stays on a push to a branch of the repository, without reading permissions", async () => {
      await receiveSynchronize({
        sender: forkContributor,
        labels: [autoMergeLabel],
      });

      expect(deletedPaths).not.toContain(automergeLabelPath);
    });
  });

  test("republishes the owner's home once the review can be asked again", async () => {
    // the push is dated by the payload's `updated_at`, in 2019
    const reviewer = { id: 2, login: "reviewer", type: "User" };
    storedPr = {
      reviews: {
        ...createEmptyReviews(),
        changesRequested: [reviewer],
        reviewed: [{ ...reviewer, endedAt: new Date("2019-01-01T00:00:00Z") }],
      },
    };

    await receiveSynchronize();

    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: {
        slackHomeOwnerActions: {
          canMerge: false,
          reviewerIdsToAskAgain: [reviewer.id],
        },
      },
    });
    expect(updateHome).toHaveBeenCalledWith(
      expect.objectContaining({
        id: pullRequestOpened.payload.pull_request.user.id,
      }),
    );
  });

  test("merges the pushed head once its push is handled", async () => {
    storedPr = {
      headSha: "0".repeat(40),
      reviews: {
        ...createEmptyReviews(),
        approved: [{ id: 2, login: "reviewer", type: "User" }],
      },
    };
    fetchedPr = {
      ...pullRequestOpened.payload.pull_request,
      labels: [autoMergeLabel],
      mergeable: true,
      mergeable_state: "clean",
    };

    await receiveSynchronize({ labels: [autoMergeLabel] });

    expect(mergedPaths).toEqual([
      "/repos/christophehurpeau/reviewflow-test/pulls/30/merge",
    ]);
  });

  describe("a check concluded while the push is processed", () => {
    const approved = {
      ...createEmptyReviews(),
      approved: [{ id: 2, login: "reviewer", type: "User" }],
    };

    beforeEach(() => {
      storedPr = { headSha: "0".repeat(40), reviews: approved };
      fetchedPr = {
        ...pullRequestOpened.payload.pull_request,
        labels: [autoMergeLabel],
        mergeable: true,
        mergeable_state: "clean",
      };
    });

    test("is caught up when it passed", async () => {
      ciStates = ["pending", "success"];

      await receiveSynchronize({ labels: [autoMergeLabel] });

      expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
        $set: {
          checksConclusion: {},
          statusesConclusion: {
            "ci/test": { ...ciStatus, state: "success" },
          },
        },
      });
      expect(postedStatusDescriptions).toEqual([
        "Checks in progress",
        "✓ PR ready to merge !",
      ]);
      expect(mergedPaths).toHaveLength(1);
    });

    test("prevents the merge when it failed", async () => {
      ciStates = ["pending", "failure"];

      await receiveSynchronize({ labels: [autoMergeLabel] });

      expect(postedStatusDescriptions.at(-1)).toBe("Checks failed: ci/test");
      expect(mergedPaths).toEqual([]);
    });
  });

  test("leaves a head that moved again to the processing of the newer one", async () => {
    fetchedPr = {
      ...pullRequestOpened.payload.pull_request,
      head: {
        ...pullRequestOpened.payload.pull_request.head,
        sha: "f".repeat(40),
      },
    };

    await receiveSynchronize();

    expect(postedStatusContexts).toEqual([]);
    expect(partialUpdateOnePr).not.toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        "flowDates.lastPushedAt": expect.any(Date),
      }),
    });
  });

  describe("link asking a review again", () => {
    const reviewer = { id: 42, login: "reviewer", type: "User" };
    const recipient = { id: 302_891, login: "christophehurpeau" };

    beforeEach(() => {
      reviews = [
        {
          id: 5,
          user: reviewer,
          state: "CHANGES_REQUESTED",
          author_association: "MEMBER",
          submitted_at: "2019-10-04T09:00:00Z",
        },
      ];
      storedPr = {
        reviews: {
          ...createEmptyReviews(),
          changesRequested: [reviewer],
          reviewed: [
            { ...reviewer, endedAt: new Date("2019-10-04T09:00:00Z") },
          ],
        },
        reRequestReviewMessages: [
          { reviewId: 5, reviewerId: reviewer.id, isLinkShown: false },
        ],
      };
      sentMessages = [
        {
          _id: "message",
          message: { text: "without" },
          reRequestReviewTexts: { withLink: "with", withoutLink: "without" },
          sentTo: [{ user: recipient, channel: "D1", ts: "1" }],
        },
      ];
    });

    test("is added once someone pushes", async () => {
      await receiveSynchronize();

      expect(updateMessage).toHaveBeenCalledExactlyOnceWith(
        recipient,
        "1",
        "D1",
        expect.objectContaining({ text: "with" }),
      );
    });

    test("is not added by a push of reviewflow", async () => {
      await receiveSynchronize({
        sender: {
          id: 7,
          login: `${process.env.REVIEWFLOW_NAME}[bot]`,
          type: "Bot",
        },
      });

      expect(updateMessage).not.toHaveBeenCalled();
    });
  });
});
