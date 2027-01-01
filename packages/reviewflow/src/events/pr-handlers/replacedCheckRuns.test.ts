import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestEdited from "../../__fixtures__/pull_request_30.edited.json";
import { initTeamSlack } from "../../context/slack/initTeamSlack.ts";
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
  initTeamSlack: vi.fn(),
}));

nock.disableNetConnect();

const { pull_request: pullRequest, ...pullRequestPayload } =
  pullRequestEdited.payload;
const headSha = pullRequest.head.sha;
const { repository, organization, sender, installation } = pullRequestPayload;

const CANCELLED_SUITE = 101;
const NEWER_SUITE = 102;

interface CheckRun {
  suite: number;
  name?: string;
  conclusion: string | null;
  completedAt?: string;
}

const workflowRun = (suite: number, overrides: object = {}) => ({
  id: suite + 1000,
  check_suite_id: suite,
  workflow_id: 1,
  event: "pull_request",
  head_branch: "feature",
  run_number: suite,
  run_started_at: "2026-01-01T10:00:00Z",
  ...overrides,
});

const checkRunOf = ({
  suite,
  name = "test",
  conclusion,
  // the cancelled run ends first, as the newer one starts
  completedAt = `2026-01-01T10:0${suite - 100}:00Z`,
}: CheckRun) => ({
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  completed_at: conclusion === null ? null : completedAt,
  details_url: `https://github.com/reviewflow/reviewflow-test/actions/runs/${suite + 1000}/job/1`,
  output: { title: null },
  check_suite: { id: suite },
});

const storedCheckRunOf = (checkRun: CheckRun) => {
  const { check_suite: suite, output, ...stored } = checkRunOf(checkRun);
  return { ...stored, title: output.title };
};

const applyUpdate = (
  target: Record<string, any>,
  { $set = {}, $unset = {} }: { $set?: object; $unset?: object },
): void => {
  const resolvePath = (path: string): [Record<string, any>, string] => {
    const separatorIndex = path.indexOf(".");
    return separatorIndex === -1
      ? [target, path]
      : [target[path.slice(0, separatorIndex)], path.slice(separatorIndex + 1)];
  };
  for (const [path, value] of Object.entries($set)) {
    const [parent, key] = resolvePath(path);
    parent[key] = value;
  }
  for (const path of Object.keys($unset)) {
    const [parent, key] = resolvePath(path);
    // oxlint-disable-next-line typescript/no-dynamic-delete
    delete parent[key];
  }
};

describe("check runs of a workflow run replaced by another", () => {
  let probot: Probot;
  let storedPr: Record<string, any>;
  let workflowRuns: object[];
  let workflowRunsStatus: number;
  let workflowRunsReads: number;
  let listedCheckRuns: CheckRun[];
  let statusStates: string[];
  let pullRequestLabels: object[];
  let otherPullRequestOnHead: object | undefined;
  const findOtherPullRequestOnHead = vi.fn();
  const updateHome = vi.fn();

  const receiveCheckRun = (checkRun: CheckRun): Promise<void> =>
    probot.receive({
      id: "1",
      name: "check_run",
      payload: {
        action: checkRun.conclusion === null ? "created" : "completed",
        check_run: {
          ...checkRunOf(checkRun),
          id: checkRun.suite,
          head_sha: headSha,
          pull_requests: [{ id: pullRequest.id, number: 30 }],
        },
        repository,
        organization,
        sender,
        installation,
      },
    } as any);

  const receiveEdited = (payload: object = {}): Promise<void> =>
    probot.receive({
      id: "1",
      name: "pull_request",
      payload: { ...pullRequestEdited.payload, ...payload },
    } as any);

  const storedConclusions = (): Record<string, string | null> =>
    Object.fromEntries(
      Object.entries(
        storedPr.checksConclusion as Record<
          string,
          { conclusion: string | null }
        >,
      ).map(([key, { conclusion }]) => [key, conclusion]),
    );

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    storedPr = {
      _id: "pr-id",
      ...storedPrIdentity,
      commentId: 1,
      headSha,
      reviews: createEmptyReviews(),
      assignees: [],
      unresolvedThreads: [],
      checksConclusion: {},
      statusesConclusion: {},
      flowDates: {
        createdAt: new Date("2021-11-10T16:18:08Z"),
        openedAt: new Date("2021-11-10T16:18:08Z"),
      },
    };
    workflowRuns = [workflowRun(CANCELLED_SUITE), workflowRun(NEWER_SUITE)];
    workflowRunsStatus = 200;
    workflowRunsReads = 0;
    listedCheckRuns = [];
    statusStates = [];
    pullRequestLabels = pullRequest.labels;
    otherPullRequestOnHead = undefined;
    findOtherPullRequestOnHead.mockClear();
    updateHome.mockClear();
    vi.mocked(initTeamSlack).mockResolvedValue({
      ...voidTeamSlack(),
      updateHome,
    });

    probot = await initializeProbotApp({
      prs: {
        findAll: () => Promise.resolve([structuredClone(storedPr)]),
        findOne: (criteria: { _id?: { $ne?: string } }) => {
          if (criteria._id?.$ne === undefined) {
            return Promise.resolve(structuredClone(storedPr));
          }
          findOtherPullRequestOnHead(criteria);
          return Promise.resolve(otherPullRequestOnHead);
        },
        partialUpdateOne: (_: unknown, update: object) => {
          applyUpdate(storedPr, structuredClone(update));
          return Promise.resolve();
        },
      },
    });
    mockAccessToken();
    mockLabels();
    nock("https://api.github.com")
      .persist()
      .get(/\/actions\/runs/)
      .reply(
        () =>
          [
            workflowRunsStatus,
            workflowRunsStatus === 200
              ? {
                  total_count: workflowRuns.length,
                  workflow_runs: workflowRuns,
                }
              : { message: "Resource not accessible by integration" },
          ] as any,
      )
      .on("request", () => {
        workflowRunsReads++;
      });
    nock("https://api.github.com")
      .persist()
      .get(/\/issues\/comments\/1/)
      .reply(200, { id: 1, body: "### Progress\n\n### Options:\n" })
      .get(/\/check-runs/)
      .reply(200, () => ({ check_runs: listedCheckRuns.map(checkRunOf) }))
      .get(/\/commits\/[^/]+\/status/)
      .reply(200, { statuses: [] })
      .get(/\/pulls\/30$/)
      .reply(200, () => ({ ...pullRequest, labels: pullRequestLabels }))
      .get(/\/pulls\/30\/commits/)
      .reply(200, [])
      .get(/\/(reviews|requested_reviewers)/)
      .reply(200, []);
    nock("https://api.github.com")
      .persist()
      .patch(/.*/)
      .reply(200, {})
      .post(/\/labels$/)
      .reply(200, [])
      .post(/\/statuses\//)
      .reply(200, async (request: Request) => {
        const { state, description } = (await request.json()) as {
          state: string;
          description: string;
        };
        statusStates.push(`${state}: ${description}`);
        return {};
      })
      .post(/.*/)
      .reply(200, {});
    nock("https://api.github.com").persist().delete(/.*/).reply(200, {});
  });

  test("a cancelled check is forgotten once the newer run passed", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");

    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(storedConclusions()).toEqual({ "102_test": "success" });
    expect(statusStates.at(-1)).not.toContain("Checks failed");
  });

  test("a cancelled check received after the success of the newer run is not kept", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: null });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });

    expect(storedConclusions()).toEqual({ "102_test": "success" });
    expect(statusStates.join("\n")).not.toContain("Checks failed");
  });

  test("a cancelled check received last does not hold the automerge back", async () => {
    pullRequestLabels = [
      {
        id: 1_285_313_520,
        name: ":vertical_traffic_light: automerge",
      },
    ];
    storedPr.checksConclusion = {
      "101_test": storedCheckRunOf({
        suite: CANCELLED_SUITE,
        conclusion: null,
      }),
      "102_test": storedCheckRunOf({
        suite: NEWER_SUITE,
        conclusion: "success",
      }),
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });

    expect(vi.getTimerCount()).toBe(1);
  });

  test("the check is pending while the newer run is in progress", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: null });

    expect(storedConclusions()).toEqual({ "102_test": null });
    expect(statusStates.at(-1)).toBe("pending: Checks in progress");
  });

  test("the check fails when the newer run does", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "failure" });

    expect(storedConclusions()).toEqual({ "102_test": "failure" });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
  });

  test("a cancelled check alone stays failed, without asking github for the runs", async () => {
    await receiveCheckRun({
      suite: NEWER_SUITE,
      name: "lint",
      conclusion: "success",
    });
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });

    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_lint": "success",
    });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
    expect(workflowRunsReads).toBe(0);
  });

  test("a failure is not replaced by a newer run", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "failure" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(storedConclusions()).toEqual({
      "101_test": "failure",
      "102_test": "success",
    });
    expect(workflowRunsReads).toBe(0);
  });

  test.each([
    ["another workflow", { workflow_id: 2 }],
    ["the same workflow started by another event", { event: "push" }],
    ["the same workflow on another branch", { head_branch: "other" }],
    ["an older run", { run_number: 1 }],
    [
      "a run started before the cancelled one was re-run",
      { run_started_at: "2026-01-01T09:00:00Z" },
    ],
  ])("a cancelled check is not replaced by %s", async (_, overrides) => {
    workflowRuns = [
      workflowRun(CANCELLED_SUITE),
      workflowRun(NEWER_SUITE, overrides),
    ];

    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_test": "success",
    });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
  });

  test("a cancelled check is not replaced by a newer run that skipped it", async () => {
    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "skipped" });

    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_test": "skipped",
    });
  });

  test("a cancelled check is not replaced by the older result of a run whose failed jobs were re-run", async () => {
    workflowRuns = [
      workflowRun(10, { run_started_at: "2026-01-01T12:00:00Z" }),
      workflowRun(11, { run_started_at: "2026-01-01T10:30:00Z" }),
    ];

    await receiveCheckRun({
      suite: 10,
      conclusion: "success",
      completedAt: "2026-01-01T10:10:00Z",
    });
    await receiveCheckRun({
      suite: 11,
      conclusion: "cancelled",
      completedAt: "2026-01-01T11:30:00Z",
    });

    expect(workflowRunsReads).toBe(1);
    expect(storedConclusions()).toEqual({
      "10_test": "success",
      "11_test": "cancelled",
    });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
  });

  test("a cancelled check is kept when another open pull request has the same head", async () => {
    otherPullRequestOnHead = { _id: "other-pr-id" };

    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    expect(findOtherPullRequestOnHead).not.toHaveBeenCalled();

    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(findOtherPullRequestOnHead).toHaveBeenCalledExactlyOnceWith({
      "repo.id": storedPrIdentity.repo.id,
      headSha,
      isClosed: false,
      _id: { $ne: "pr-id" },
    });
    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_test": "success",
    });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
  });

  test("each check of a matrix is replaced by its own", async () => {
    await receiveCheckRun({
      suite: CANCELLED_SUITE,
      name: "test (24)",
      conclusion: "cancelled",
    });
    await receiveCheckRun({
      suite: CANCELLED_SUITE,
      name: "test (26)",
      conclusion: "cancelled",
    });
    await receiveCheckRun({
      suite: NEWER_SUITE,
      name: "test (24)",
      conclusion: "success",
    });

    expect(storedConclusions()).toEqual({
      "101_test_(26)": "cancelled",
      "102_test_(24)": "success",
    });
  });

  test("a cancelled check stays failed when github refuses to list the runs", async () => {
    workflowRunsStatus = 403;

    await receiveCheckRun({ suite: CANCELLED_SUITE, conclusion: "cancelled" });
    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_test": "success",
    });
    expect(statusStates.at(-1)).toBe("failure: Checks failed: test");
  });

  test("a pull request already stuck is unblocked when it is edited", async () => {
    // the first edit refreshes the home for the title and the lint statuses
    await receiveEdited();
    updateHome.mockClear();
    storedPr.checksConclusion = {
      "101_test": storedCheckRunOf({
        suite: CANCELLED_SUITE,
        conclusion: "cancelled",
      }),
      "102_test": storedCheckRunOf({
        suite: NEWER_SUITE,
        conclusion: "success",
      }),
    };

    await receiveEdited();

    expect(storedConclusions()).toEqual({ "102_test": "success" });
    expect(statusStates.at(-1)).not.toContain("Checks failed");
    expect(updateHome).toHaveBeenCalledOnce();
  });

  test("a cancelled check stored without its completion date is kept", async () => {
    storedPr.checksConclusion = {
      "101_test": { name: "test", conclusion: "cancelled" },
    };

    await receiveCheckRun({ suite: NEWER_SUITE, conclusion: "success" });

    expect(storedConclusions()).toEqual({
      "101_test": "cancelled",
      "102_test": "success",
    });
  });

  test("a cancelled check read with a new head is not kept", async () => {
    storedPr.headSha = "0".repeat(40);
    listedCheckRuns = [
      { suite: CANCELLED_SUITE, conclusion: "cancelled" },
      { suite: NEWER_SUITE, conclusion: "success" },
    ];

    await receiveEdited();

    expect(storedPr.headSha).toBe(headSha);
    expect(storedConclusions()).toEqual({ "102_test": "success" });
  });
});
