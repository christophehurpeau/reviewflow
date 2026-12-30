import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import pullRequestOpened from "../../__fixtures__/pull_request_30.opened.json";
import pullRequestCommits from "../../__fixtures__/pull_request_30_commits.json";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import {
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
  storedPrIdentity,
} from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";
import commentBodyV3InitialAfterEditSimple from "./actions/utils/body/mocks/commentBody-v3-initialAfterEdit-simpleWithProgress.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

describe("opened", (): void => {
  let probot: Probot;
  const findOnePr = vi.fn(() => Promise.resolve(undefined));
  const insertOnePr = vi.fn(() =>
    Promise.resolve({ ...storedPrIdentity, commentId: 1 }),
  );
  const partialUpdateOnePr = vi.fn();

  beforeEach(async () => {
    probot = await initializeProbotApp({
      prs: {
        findOne: findOnePr,
        insertOne: insertOnePr,
        partialUpdateOne: partialUpdateOnePr,
      },
    });
    mockAccessToken();
    mockLabels();
  });

  test("edits the pull request when pull request is opened", async (): Promise<void> => {
    let editedComment: unknown;
    const scope = nock("https://api.github.com")
      .get("/repos/reviewflow/reviewflow-test/issues/30/comments")
      .times(1)
      .reply(200, [])

      .post(
        "/repos/reviewflow/reviewflow-test/issues/30/comments",
        '{"body":"This will be auto filled by reviewflow."}',
      )
      .reply(200, async (request: Request) => request.json())

      .patch("/repos/reviewflow/reviewflow-test/issues/comments/1")
      .reply(200, async (request: Request) => {
        editedComment = await request.json();
        return editedComment;
      })

      .get("/repos/reviewflow/reviewflow-test/pulls/30/commits?per_page=100")
      .reply(200, pullRequestCommits)

      .post(
        "/repos/reviewflow/reviewflow-test/issues/30/assignees",
        '{"assignees":["christophehurpeau"]}',
      )
      .reply(200, {})

      .post(
        "/repos/reviewflow/reviewflow-test/issues/30/labels",
        '{"labels":[":ok_hand: code/needs-review"]}',
      )
      .reply(200, [
        {
          id: 1_210_432_920,
          node_id: "MDU6TGFiZWwxMjEwNDMyOTIw",
          url: "https://api.github.com/repos/reviewflow/reviewflow-test/labels/:ok_hand:%20code/needs-review",
          name: ":ok_hand: code/needs-review",
          color: "9e6a03",
          default: false,
          description: null,
        },
      ])

      .get(
        "/repos/reviewflow/reviewflow-test/commits/2ab411d5c55f25f3dc2de6a3244f290a804e33da/check-runs?per_page=100",
      )
      .times(3)
      .reply(200, { check_runs: [] })

      .get("/repos/reviewflow/reviewflow-test/pulls/30/reviews")
      .reply(200, [])

      .get(
        "/repos/reviewflow/reviewflow-test/commits/2ab411d5c55f25f3dc2de6a3244f290a804e33da/status?per_page=100",
      )
      .times(2)
      .reply(200, { statuses: [] })

      .post(
        "/repos/reviewflow/reviewflow-test/statuses/2ab411d5c55f25f3dc2de6a3244f290a804e33da",
        '{"context":"reviewflow-dev/lint-pr","state":"success","description":"✓ PR is valid"}',
      )
      .reply(200, {})

      .post(
        "/repos/reviewflow/reviewflow-test/statuses/2ab411d5c55f25f3dc2de6a3244f290a804e33da",
        '{"context":"reviewflow-dev","state":"failure","description":"Awaiting review... Perhaps request someone ?"}',
      )
      .reply(200, {});

    await probot.receive({
      id: "1",
      name: pullRequestOpened.event as any,
      //https://github.com/microsoft/TypeScript/issues/32063
      payload:
        pullRequestOpened.payload as unknown as ProbotEvent<"pull_request.opened">["payload"],
    });

    expect(editedComment).toEqual({
      body: commentBodyV3InitialAfterEditSimple.replace(
        /christophehurpeau\/reviewflow/g,
        "reviewflow/reviewflow-test",
      ),
    });
    expect(insertOnePr).toHaveBeenCalledWith(
      expect.objectContaining({
        labels: [],
        headRef: "christophehurpeau-patch-2",
        baseRef: "master",
        baseSha: "555c182f2a1353cac4b13af8f1f592640a146b1d",
        headRepoFullName: "reviewflow/reviewflow-test",
      }),
    );
    expect(partialUpdateOnePr).toHaveBeenCalledWith(expect.anything(), {
      $set: expect.objectContaining({
        flowDates: expect.objectContaining({ lastPushedAt: expect.any(Date) }),
      }),
    });
    expect(scope.pendingMocks()).toEqual([]);
    expect(scope.activeMocks()).toEqual([]);
  });
});
