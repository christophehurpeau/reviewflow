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

test("keeps an auto-merge with [skip ci] enabled before the event of its label is handled", async (): Promise<void> => {
  const probot = await initializeProbotApp();
  mockAccessToken();
  mockLabels();

  const { payload } = pullRequestReadyForReview;
  const pullRequest = {
    ...payload.pull_request,
    draft: false,
    labels: [
      {
        id: fixturesLabelRoles!["merge/automerge"]!,
        name: ":vertical_traffic_light: automerge",
        color: "238636",
        description: null,
      },
      {
        id: fixturesLabelRoles!["merge/skip-ci"]!,
        name: ":vertical_traffic_light: skip-ci",
        color: "a5d6ff",
        description: null,
      },
    ],
    auto_merge: {
      enabled_by: payload.sender,
      merge_method: "squash",
      commit_title: `${payload.pull_request.title} [skip ci] (#54)`,
      commit_message: "",
    },
  };
  const writtenBodies: string[] = [];
  const graphqlQueries: string[] = [];

  nock("https://api.github.com")
    .get("/repos/reviewflow/reviewflow-test/issues/comments/1?issue_number=54")
    .reply(200, {
      id: 1,
      body: "### Options:\n- [ ] <!-- reviewflow-autoMergeWithSkipCi -->skip-ci\n- [ ] <!-- reviewflow-autoMerge -->automerge\n### Actions:\n",
    })
    .patch(
      "/repos/reviewflow/reviewflow-test/issues/comments/1",
      ({ body }: { body: string }) => {
        writtenBodies.push(body);
        return true;
      },
    )
    .reply(200, { updated_at: "2026-12-23T10:00:00Z" })
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/check-runs?per_page=100`,
    )
    .reply(200, { check_runs: [] })
    .get(
      `/repos/reviewflow/reviewflow-test/commits/${pullRequest.head.sha}/status?per_page=100`,
    )
    .reply(200, { statuses: [] })
    .post("/graphql", ({ query }: { query: string }) => {
      graphqlQueries.push(query);
      return true;
    })
    .times(2)
    .reply(200, { data: {} });

  await probot.receive({
    id: "1",
    name: "pull_request",
    payload: {
      ...payload,
      action: "auto_merge_enabled",
      pull_request: pullRequest,
    } as any,
  });

  expect(writtenBodies.at(-1)).toContain(
    "[x] <!-- reviewflow-autoMergeWithSkipCi -->",
  );
  expect(graphqlQueries).toEqual([]);
  nock.cleanAll();
});
