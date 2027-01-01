import { describe, expect, it, vi } from "vitest";
import type { ReviewflowPr, SlackSentMessage } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { voidTeamSlack } from "../../../context/slack/voidTeamSlack.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestFromRestEndpoint } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import {
  calcAndUpdateChecksAndStatuses,
  getChecksAndStatusesState,
} from "./calcAndUpdateChecksAndStatuses.ts";

vi.mock("./utils/syncLabel.ts", () => ({
  syncLabels: () => Promise.resolve([]),
}));

const repoContext: RepoContext = {
  config: {},
  options: defaultAccountOptions,
} as unknown as RepoContext;

const buildPr = (overrides: Partial<ReviewflowPr>): ReviewflowPr =>
  ({
    checksConclusion: {},
    statusesConclusion: {},
    ...overrides,
  }) as unknown as ReviewflowPr;

describe("getChecksAndStatusesState", () => {
  it("reports nothing when the pull request has no conclusion recorded", () => {
    expect(
      getChecksAndStatusesState(
        buildPr({ checksConclusion: undefined }),
        repoContext,
      ),
    ).toBeUndefined();
    expect(
      getChecksAndStatusesState(
        buildPr({ statusesConclusion: undefined }),
        repoContext,
      ),
    ).toBeUndefined();
  });

  it("passes once everything settled without failure", () => {
    const pr = buildPr({
      checksConclusion: { a: { name: "build", conclusion: "success" } },
      statusesConclusion: { b: { context: "netlify", state: "success" } },
    });

    expect(getChecksAndStatusesState(pr, repoContext)).toBe("passed");
  });

  it("fails as soon as one check failed", () => {
    const pr = buildPr({
      checksConclusion: {
        a: { name: "build", conclusion: "failure" },
        b: { name: "test", conclusion: "success" },
      },
    });

    expect(getChecksAndStatusesState(pr, repoContext)).toBe("failed");
  });

  it("pends while a check has not concluded", () => {
    const pr = buildPr({
      checksConclusion: { a: { name: "build", conclusion: null } },
    });

    expect(getChecksAndStatusesState(pr, repoContext)).toBe("pending");
  });

  /**
   * The home only republishes on a transition, so a check event that leaves the
   * state alone must compare equal — that is what keeps a busy repo from
   * queueing dozens of renders for one pull request.
   */
  it("stays equal when another check succeeds alongside a failure", () => {
    const before = buildPr({
      checksConclusion: { a: { name: "build", conclusion: "failure" } },
    });
    const after = buildPr({
      checksConclusion: {
        a: { name: "build", conclusion: "failure" },
        b: { name: "test", conclusion: "success" },
      },
    });

    expect(getChecksAndStatusesState(after, repoContext)).toBe(
      getChecksAndStatusesState(before, repoContext),
    );
  });

  it("changes when the last pending check fails", () => {
    const before = buildPr({
      checksConclusion: { a: { name: "build", conclusion: null } },
    });
    const after = buildPr({
      checksConclusion: { a: { name: "build", conclusion: "failure" } },
    });

    expect(getChecksAndStatusesState(before, repoContext)).toBe("pending");
    expect(getChecksAndStatusesState(after, repoContext)).toBe("failed");
  });
});

describe("failed checks slack message", () => {
  const owner = { id: 10, login: "owner", type: "User" };
  const prLink =
    "<https://github.com/reviewflow/reviewflow-test/pull/30|reviewflow/reviewflow-test#30>";

  it("links each failed check to its url, and strikes the links once passed", async () => {
    const sentMessages: SlackSentMessage[] = [];
    const appContext = {
      mongoStores: {
        slackSentMessages: {
          findAll: vi.fn(() => Promise.resolve([...sentMessages])),
          insertOne: vi.fn((message: SlackSentMessage) => {
            sentMessages.push(message);
            return Promise.resolve(message);
          }),
          partialUpdateMany: vi.fn(() => Promise.resolve()),
        },
      },
    } as unknown as AppContext;
    const slack = {
      ...voidTeamSlack(),
      postMessage: vi.fn(() =>
        Promise.resolve({ ts: "ts", channel: "dm", user: owner }),
      ),
      updateMessage: vi.fn(() => Promise.resolve(null)),
    };
    const slackRepoContext = {
      ...repoContext,
      slack,
      labels: {},
      repoEmbed: { id: 2, name: "reviewflow-test" },
      accountEmbed: { id: 1, login: "reviewflow", type: "Organization" },
      repoFullName: "reviewflow/reviewflow-test",
    } as unknown as RepoContext;
    const pullRequest = {
      id: 300,
      number: 30,
      html_url: "https://github.com/reviewflow/reviewflow-test/pull/30",
      closed_at: null,
      user: owner,
      assignees: [owner],
      labels: [],
    } as unknown as PullRequestFromRestEndpoint;
    const update = (conclusion: "failure" | "success") =>
      calcAndUpdateChecksAndStatuses(
        {} as unknown as ProbotEvent<EventsWithRepository>,
        appContext,
        slackRepoContext,
        pullRequest,
        {
          reviewflowPr: buildPr({
            headSha: "sha",
            checksConclusion: {
              a: {
                name: "build",
                conclusion,
                details_url: "https://ci.example/1",
              },
              b: { name: "lint", conclusion },
            },
          }),
        } as unknown as ReviewflowPrContext,
        false,
      );

    await update("failure");
    const text = `:red_circle: Checks <https://ci.example/1|\`build\`>, \`lint\` failed on your PR ${prLink}`;
    expect(slack.postMessage).toHaveBeenCalledWith(
      "pr-checksAndStatuses",
      expect.objectContaining({ id: 10 }),
      { text },
    );

    await update("success");
    expect(slack.updateMessage).toHaveBeenCalledWith(owner, "ts", "dm", {
      text: `~${text}~`,
    });
  });
});
