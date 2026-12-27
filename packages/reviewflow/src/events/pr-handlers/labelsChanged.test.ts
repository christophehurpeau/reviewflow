import { expect, test, vi } from "vitest";
import pullRequestReadyForReview from "../../__fixtures__/pull_request_54.ready_for_review.json";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import {
  fixturesLabelRoles,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
} from "../../tests/setup.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

const automergeLabel = {
  id: fixturesLabelRoles!["merge/automerge"]!,
  name: ":vertical_traffic_light: automerge",
  color: "238636",
  description: null,
};

test("leaves automerge unchecked and removes its label when it is refused", async (): Promise<void> => {
  const probot = await initializeProbotApp();
  mockAccessToken();
  mockLabels();

  const { payload } = pullRequestReadyForReview;
  const pullRequest = {
    ...payload.pull_request,
    labels: [automergeLabel],
    // reviewflow does not enable auto-merge on a closed pull request
    state: "closed",
  };
  const writtenBodies: string[] = [];

  const scope = nock("https://api.github.com")
    .get("/repos/reviewflow/reviewflow-test/issues/comments/1?issue_number=54")
    .reply(200, {
      id: 1,
      body: "### Options:\n- [ ] <!-- reviewflow-autoMerge -->automerge\n### Actions:\n",
    })
    .get("/repos/reviewflow/reviewflow-test/pulls/54")
    .reply(200, pullRequest)
    .get(
      `/repos/reviewflow/reviewflow-test/collaborators/${payload.sender.login}/permission`,
    )
    .reply(200, { permission: "write" })
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/check-runs?per_page=100`,
    )
    .times(2)
    .reply(200, { check_runs: [] })
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/status?per_page=100`,
    )
    .reply(200, { statuses: [] })
    .post(`/repos/reviewflow/reviewflow-test/statuses/${pullRequest.head.sha}`)
    .reply(200)
    .delete(
      `/repos/reviewflow/reviewflow-test/issues/54/labels/${encodeURIComponent(automergeLabel.name)}`,
    )
    .reply(200, [])
    .patch(
      "/repos/reviewflow/reviewflow-test/issues/comments/1",
      ({ body }: { body: string }) => {
        writtenBodies.push(body);
        return true;
      },
    )
    .reply(200, { updated_at: "2026-12-23T10:00:00Z" });

  await probot.receive({
    id: "1",
    name: "pull_request",
    payload: {
      ...payload,
      action: "labeled",
      label: automergeLabel,
      pull_request: pullRequest,
    } as any,
  });

  expect(writtenBodies.at(-1)).toContain("- [ ] <!-- reviewflow-autoMerge -->");
  // the label is removed
  expect(scope.pendingMocks()).toEqual([]);
});

test("removes the automerge label added without write access", async (): Promise<void> => {
  const probot = await initializeProbotApp();
  mockAccessToken();
  mockLabels();

  const { payload } = pullRequestReadyForReview;
  const pullRequest = { ...payload.pull_request, labels: [automergeLabel] };
  const comments: string[] = [];

  const scope = nock("https://api.github.com")
    .get("/repos/reviewflow/reviewflow-test/issues/comments/1?issue_number=54")
    .reply(200, { id: 1, body: "### Options:\n### Actions:\n" })
    .get("/repos/reviewflow/reviewflow-test/pulls/54")
    .reply(200, pullRequest)
    .get(
      `/repos/reviewflow/reviewflow-test/collaborators/${payload.sender.login}/permission`,
    )
    .reply(200, { permission: "read" })
    .delete(
      `/repos/reviewflow/reviewflow-test/issues/54/labels/${encodeURIComponent(automergeLabel.name)}`,
    )
    .reply(200, [])
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/check-runs?per_page=100`,
    )
    .times(2)
    .reply(200, { check_runs: [] })
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/status?per_page=100`,
    )
    .reply(200, { statuses: [] })
    .post(`/repos/reviewflow/reviewflow-test/statuses/${pullRequest.head.sha}`)
    .reply(200)
    .post(
      "/repos/reviewflow/reviewflow-test/issues/54/comments",
      ({ body }: { body: string }) => {
        comments.push(body);
        return true;
      },
    )
    .reply(200);

  await probot.receive({
    id: "1",
    name: "pull_request",
    payload: {
      ...payload,
      action: "labeled",
      label: automergeLabel,
      pull_request: pullRequest,
    } as any,
  });

  expect(comments).toEqual([expect.stringContaining("write access")]);
  expect(scope.pendingMocks()).toEqual([]);
});
