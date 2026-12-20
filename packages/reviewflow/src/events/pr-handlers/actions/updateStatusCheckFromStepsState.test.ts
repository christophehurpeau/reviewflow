import { describe, expect, it, vi } from "vitest";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { updateStatusCheckFromStepsState } from "./updateStatusCheckFromStepsState.ts";
import type { StepsState } from "./utils/steps/calcStepsState.ts";

const bypassProgressLabel = { id: 1, name: "merge/bypass-progress" };

const stepsStateWithFailedChecks = {
  write: { state: "passed" },
  checks: { state: "failed", isFailed: true },
} as unknown as StepsState;

const pullRequest = {
  head: { sha: "head-sha" },
  labels: [bypassProgressLabel],
} as unknown as PullRequestWithDecentData;

const createRepoContext = (disableBypassMergeFor: string[]): RepoContext =>
  ({
    config: {},
    options: { ...defaultAccountOptions, disableBypassMergeFor },
    labels: { "merge/bypass-progress": bypassProgressLabel },
    repoEmbed: { name: "shared-configs" },
  }) as unknown as RepoContext;

const runWithBypassLabel = async (
  repoContext: RepoContext,
): Promise<{ result: string; postedState: unknown }> => {
  const createCommitStatus = vi.fn(() => Promise.resolve());
  const context = {
    log: { debug: vi.fn() },
    repo: <T extends object>(params: T): T => params,
    octokit: { rest: { repos: { createCommitStatus } } },
  } as unknown as ProbotEvent<"pull_request.labeled">;

  const result = await updateStatusCheckFromStepsState(
    stepsStateWithFailedChecks,
    pullRequest,
    context,
    repoContext,
    {
      mongoStores: { prs: { partialUpdateOne: vi.fn() } },
    } as unknown as AppContext,
    {
      reviewflowPr: {
        flowStatus: { type: "pending", title: "previous", summary: "" },
      },
    } as unknown as ReviewflowPrContext,
  );

  return {
    result,
    postedState: (createCommitStatus.mock.calls[0] as unknown[])[0],
  };
};

describe("updateStatusCheckFromStepsState", () => {
  it("passes the status when the bypass label is on the pull request", async () => {
    const { result, postedState } = await runWithBypassLabel(
      createRepoContext([]),
    );

    expect(result).toBe("success");
    expect(postedState).toMatchObject({
      sha: "head-sha",
      state: "success",
      description: "⚠️ PR merge bypass",
    });
  });

  it("ignores the bypass label on a repository where bypass is disabled", async () => {
    const { result, postedState } = await runWithBypassLabel(
      createRepoContext(["*shared-*"]),
    );

    expect(result).toBe("failure");
    expect(postedState).toMatchObject({ sha: "head-sha", state: "failure" });
  });
});
