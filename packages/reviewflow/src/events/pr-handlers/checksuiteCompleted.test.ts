import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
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
import type { ProbotEvent } from "../probot-types.ts";
import { createEmptyReviews } from "./utils/groupReviewsWithState.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

const codeNeedsReviewLabel = {
  id: 1_210_432_920,
  name: ":ok_hand: code/needs-review",
};
const autoMergeLabel = {
  id: 1_285_313_520,
  name: ":vertical_traffic_light: automerge",
};

/*
 * A check suite gives no label, so the reschedule it creates is the only place where the
 * automerge opt-in can be checked. https://github.com/christophehurpeau/check-package-dependencies/pull/900
 * was merged without it.
 */
const checkSuiteCompletedPayload = {
  action: "completed",
  check_suite: {
    id: 1,
    head_sha: "2ab411d5c55f25f3dc2de6a3244f290a804e33da",
    status: "completed",
    conclusion: "success",
    app: { id: 15_368, name: "GitHub Actions", slug: "github-actions" },
    pull_requests: [
      { id: 324_609_850, number: 30 },
      { id: 324_609_851, number: 31 },
    ],
  },
  repository: pullRequestEdited.payload.repository,
  organization: pullRequestEdited.payload.organization,
  sender: pullRequestEdited.payload.sender,
  installation: pullRequestEdited.payload.installation,
};

const mockReviewflowComment = (prNumber: number): void => {
  nock("https://api.github.com")
    .get(
      `/repos/reviewflow/reviewflow-test/issues/comments/1?issue_number=${prNumber}`,
    )
    .times(2)
    .reply(200, { id: 1, body: "" });
};

const mockMergeablePr = (
  prNumber: number,
  labels: { id: number; name: string }[],
): nock.Scope =>
  nock("https://api.github.com")
    .get(`/repos/reviewflow/reviewflow-test/pulls/${prNumber}`)
    .reply(200, {
      ...pullRequestEdited.payload.pull_request,
      number: prNumber,
      labels,
      mergeable_state: "clean",
    });

const mockChecksAndStatuses = (
  checkRuns: { name: string; conclusion: string }[] = [],
): nock.Scope =>
  nock("https://api.github.com")
    .get(
      "/repos/reviewflow/reviewflow-test/commits/2ab411d5c55f25f3dc2de6a3244f290a804e33da/check-runs?per_page=100",
    )
    .reply(200, {
      check_runs: checkRuns.map((checkRun) => ({
        ...checkRun,
        status: "completed",
        details_url: null,
        output: { title: null },
        check_suite: { id: 1 },
      })),
    })
    .get(
      "/repos/reviewflow/reviewflow-test/commits/2ab411d5c55f25f3dc2de6a3244f290a804e33da/status?per_page=100",
    )
    .reply(200, { statuses: [] });

const mockMerge = (prNumber: number): nock.Scope =>
  nock("https://api.github.com")
    .put(`/repos/reviewflow/reviewflow-test/pulls/${prNumber}/merge`)
    .reply(200, { merged: true });

const waitFor = async (
  condition: () => boolean,
  timeout = 15_000,
): Promise<void> => {
  const end = Date.now() + timeout;
  while (!condition() && Date.now() < end) {
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
  }
};

/**
 * Receives the event, then skips the 10s before the reschedule it creates.
 * `setTimeout` alone is faked, and only until then: nock answers with real
 * timers, and so does `waitFor`.
 */
const receiveAndReschedule = async (
  probot: Probot,
  payload: unknown,
): Promise<void> => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await probot.receive({
    id: "1",
    name: "check_suite",
    payload: payload as ProbotEvent<"check_suite.completed">["payload"],
  });
  // a reschedule that was not created would leave nothing to test
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  vi.advanceTimersByTime(10_000);
  vi.useRealTimers();
};

describe("check_suite.completed", (): void => {
  let probot: Probot;
  const partialUpdateOnePr = vi.fn();

  afterEach(() => {
    vi.useRealTimers();
  });

  beforeEach(async () => {
    partialUpdateOnePr.mockClear();
    // approved, so that the label is the only thing missing on #30
    probot = await initializeProbotApp({
      prs: {
        findOne: () =>
          Promise.resolve({
            ...storedPrIdentity,
            commentId: 1,
            reviews: {
              ...createEmptyReviews(),
              approved: [{ id: 2, login: "reviewer", type: "User" }],
            },
            assignees: [],
            unresolvedThreads: [],
          }),
        partialUpdateOne: partialUpdateOnePr,
      },
    });
    mockAccessToken();
    mockLabels();
  });

  test("only merges the pull request that has the automerge label", async (): Promise<void> => {
    mockReviewflowComment(30);
    mockReviewflowComment(31);
    const prWithoutAutoMergeScope = mockMergeablePr(30, [codeNeedsReviewLabel]);
    const prWithAutoMergeScope = mockMergeablePr(31, [
      codeNeedsReviewLabel,
      autoMergeLabel,
    ]);
    const mergeWithoutAutoMergeScope = mockMerge(30);
    const mergeWithAutoMergeScope = mockMerge(31);
    mockChecksAndStatuses();

    await receiveAndReschedule(probot, checkSuiteCompletedPayload);

    await waitFor(
      () =>
        mergeWithAutoMergeScope.isDone() && prWithoutAutoMergeScope.isDone(),
    );

    expect(prWithoutAutoMergeScope.isDone()).toBe(true);
    expect(prWithAutoMergeScope.isDone()).toBe(true);
    expect(mergeWithAutoMergeScope.isDone()).toBe(true);
    expect(mergeWithoutAutoMergeScope.isDone()).toBe(false);
  });

  test("syncs what the home offers after a rescheduled merge", async (): Promise<void> => {
    mockReviewflowComment(31);
    mockMergeablePr(31, [codeNeedsReviewLabel, autoMergeLabel]);
    mockMerge(31);
    mockChecksAndStatuses();

    await receiveAndReschedule(probot, {
      ...checkSuiteCompletedPayload,
      check_suite: {
        ...checkSuiteCompletedPayload.check_suite,
        pull_requests: [{ id: 324_609_851, number: 31 }],
      },
    });

    const isSynced = (): boolean =>
      partialUpdateOnePr.mock.calls.some(
        ([, update]) => "slackHomeOwnerActions" in (update.$set ?? {}),
      );
    await waitFor(isSynced);

    expect(isSynced()).toBe(true);
  });

  test("does not merge when another check failed on the head commit", async (): Promise<void> => {
    mockReviewflowComment(31);
    const prScope = mockMergeablePr(31, [codeNeedsReviewLabel, autoMergeLabel]);
    const mergeScope = mockMerge(31);
    const checksScope = mockChecksAndStatuses([
      { name: "lint", conclusion: "failure" },
    ]);

    await receiveAndReschedule(probot, {
      ...checkSuiteCompletedPayload,
      check_suite: {
        ...checkSuiteCompletedPayload.check_suite,
        pull_requests: [{ id: 324_609_851, number: 31 }],
      },
    });

    await waitFor(() => checksScope.isDone());

    expect(prScope.isDone()).toBe(true);
    expect(checksScope.isDone()).toBe(true);
    expect(mergeScope.isDone()).toBe(false);
  });
});
