import { beforeEach, describe, expect, test, vi } from "vitest";
import { GraphqlResponseError } from "@octokit/graphql";
import type { LabelResponse } from "../../../context/initRepoLabels.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestLabels } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { PullRequestFromRestEndpoint } from "../utils/fetchPr.ts";
import {
  tryToAutomerge,
  tryToAutomergeFromReschedule,
} from "./tryToAutomerge.ts";
import type { StepsState } from "./utils/steps/calcStepsState.ts";

const createGraphQLError = (
  mutationName: string,
  message: string,
): GraphqlResponseError<unknown> =>
  new GraphqlResponseError(
    { method: "POST", url: "/graphql", query: `mutation { ${mutationName} }` },
    {},
    {
      data: null,
      errors: [
        {
          type: "UNPROCESSABLE",
          extensions: {},
          path: [mutationName],
          locations: [{ line: 1, column: 1 }],
          message,
        },
      ],
    },
  );

const createLabel = (id: number, name: string): LabelResponse => ({
  id,
  node_id: `MDU6TGFiZWwke${id}`,
  url: `https://api.github.com/repos/reviewflow/reviewflow-test/labels/${name}`,
  name,
  description: null,
  color: "238636",
  default: false,
});

const autoMergeLabel = createLabel(
  1_285_313_520,
  ":vertical_traffic_light: automerge",
);
const codeNeedsReviewLabel = createLabel(
  1_210_432_920,
  ":ok_hand: code/needs-review",
);

const headSha = "b8f2e0a6b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8";

interface ExistingComment {
  user: { login: string; type: string };
  body: string;
}

const merge = vi.fn(() => Promise.resolve({}));
const graphql = vi.fn(() => Promise.resolve({}));
const createComment = vi.fn(() => Promise.resolve({}));
const listComments = vi.fn((): ExistingComment[] => []);
const reschedule = vi.fn(() => Promise.resolve());
const listForRef = vi.fn(() => Promise.resolve({ data: { check_runs: [] } }));
const getCombinedStatusForRef = vi.fn(() =>
  Promise.resolve({ data: { statuses: [] } }),
);
const partialUpdateByKey = vi.fn(() => Promise.resolve());

const paginate = vi.fn(
  (
    _route: unknown,
    _parameters: unknown,
    mapFn: (
      response: { data: ExistingComment[] },
      done: () => void,
    ) => unknown[],
  ) => {
    mapFn({ data: listComments() }, () => {});
    return Promise.resolve([]);
  },
);

const createContext = (): ProbotEvent<"check_suite.completed"> =>
  ({
    octokit: {
      rest: {
        pulls: { merge },
        issues: { createComment, listComments },
        checks: { listForRef },
        repos: { getCombinedStatusForRef },
      },
      graphql,
      paginate,
    },
    log: { info: vi.fn(), error: vi.fn() },
    repo: (object: object) => ({
      owner: "reviewflow",
      repo: "reviewflow-test",
      ...object,
    }),
    payload: {},
  }) as unknown as ProbotEvent<"check_suite.completed">;

const createRepoContext = (allowAutoMerge = true): RepoContext =>
  ({
    labels: { "merge/automerge": autoMergeLabel },
    settings: {
      allowAutoMerge,
      defaultBranchProtectionRules: { requiresStatusChecks: true },
    },
    config: {
      disableAutoMerge: false,
      prDefaultOptions: {
        autoMerge: false,
        autoMergeWithSkipCi: false,
        deleteAfterMerge: true,
      },
    },
    accountEmbed: { id: 64_312_233, login: "reviewflow", type: "Organization" },
    repoFullName: "reviewflow/reviewflow-test",
    repoEmbed: { id: 167_861_157, name: "reviewflow-test" },
    appContext: { mongoStores: { repositories: { partialUpdateByKey } } },
    reschedule,
  }) as unknown as RepoContext;

const repo = { full_name: "reviewflow/reviewflow-test" };

const createPullRequest = (
  labels: PullRequestLabels,
): PullRequestFromRestEndpoint =>
  ({
    number: 30,
    node_id: "MDExOlB1bGxSZXF1ZXN0MzI0NjA5ODUw",
    title: "feat: update README.md",
    labels,
    draft: false,
    state: "open",
    merged_at: null,
    closed_at: null,
    auto_merge: null,
    mergeable_state: "clean",
    user: { id: 302_891, login: "christophehurpeau", type: "User" },
    head: { repo, sha: headSha },
    base: {
      repo: {
        ...repo,
        name: "reviewflow-test",
        owner: { login: "reviewflow" },
      },
    },
  }) as unknown as PullRequestFromRestEndpoint;

const createReviewflowPrContext = (
  failedCheckName?: string,
): ReviewflowPrContext =>
  ({
    commentBody: "",
    reviewflowPr: {
      headSha,
      checksConclusion: failedCheckName
        ? {
            "1_build": { name: failedCheckName, conclusion: "failure" },
          }
        : {},
      statusesConclusion: {},
      reviews: {
        approved: [],
        changesRequested: [],
        dismissed: [],
        commented: [],
      },
    },
  }) as unknown as ReviewflowPrContext;

const reviewflowPrContext = createReviewflowPrContext();

const createStepsState = (codeReviewPassed: boolean): StepsState =>
  ({
    write: { state: "passed" },
    checks: { state: "passed" },
    codeReview: { state: codeReviewPassed ? "passed" : "not-started" },
    merge: { state: "not-started" },
  }) as unknown as StepsState;

describe("tryToAutomergeFromReschedule", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("does not merge when the automerge label is not on the pull request", async (): Promise<void> => {
    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([codeNeedsReviewLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({
      wasMerged: false,
      didFailedToEnableAutoMerge: true,
    });
  });

  test("does not merge when the repository does not allow automerge", async (): Promise<void> => {
    await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(false),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
  });

  test("merges when the automerge label is still there", async (): Promise<void> => {
    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).toHaveBeenCalledWith({
      merge_method: "squash",
      owner: "reviewflow",
      repo: "reviewflow-test",
      pull_number: 30,
      commit_title: "feat: update README.md (#30)",
      commit_message: "",
    });
    expect(result).toEqual({ wasMerged: true });
  });

  test("comments once and stops rescheduling when auto merge is not allowed on the repository", async (): Promise<void> => {
    merge.mockRejectedValueOnce(new Error("Pull Request is not mergeable"));
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Auto merge is not allowed for this repository",
      ),
    );

    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(partialUpdateByKey).toHaveBeenCalled();
    expect(createComment).toHaveBeenCalledWith(
      expect.objectContaining({
        issue_number: 30,
        body: expect.stringContaining("<!-- reviewflow-auto-merge-not-allowed"),
      }),
    );
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({
      wasMerged: false,
      didFailedToEnableAutoMerge: true,
    });
  });

  test("does not comment again when auto merge is not allowed and the comment is already there", async (): Promise<void> => {
    merge.mockRejectedValueOnce(new Error("Pull Request is not mergeable"));
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Auto merge is not allowed for this repository",
      ),
    );
    listComments.mockReturnValueOnce([
      {
        user: { login: "reviewflow-dev[bot]", type: "Bot" },
        body: "<!-- reviewflow-auto-merge-not-allowed -->\nCould not enable automerge",
      },
    ]);

    await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(createComment).not.toHaveBeenCalled();
  });

  test("reports the pull request as already merged when it was merged during the mutation", async (): Promise<void> => {
    merge.mockRejectedValueOnce(new Error("Pull Request is not mergeable"));
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Pull request Pull request is already merged",
      ),
    );

    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(createComment).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false, wasAlreadyMerged: true });
  });

  test("does not merge when a check failed on the head commit", async (): Promise<void> => {
    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext: createReviewflowPrContext("build"),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false, hasFailedChecks: true });
  });

  test("re-fetches the checks when the stored conclusions are from another commit", async (): Promise<void> => {
    listForRef.mockResolvedValueOnce({
      data: {
        check_runs: [
          {
            name: "build",
            status: "completed",
            conclusion: "failure",
            details_url: null,
            output: { title: null },
            check_suite: { id: 2 },
          },
        ],
      },
    } as unknown as Awaited<ReturnType<typeof listForRef>>);

    const reviewflowPrContextWithOtherSha = createReviewflowPrContext();
    reviewflowPrContextWithOtherSha.reviewflowPr.headSha = "another-sha";

    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext: reviewflowPrContextWithOtherSha,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(listForRef).toHaveBeenCalled();
    expect(merge).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false, hasFailedChecks: true });
  });
});

describe("tryToAutomerge", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("does not merge when the automerge label is not on the pull request", async (): Promise<void> => {
    await tryToAutomerge({
      pullRequest: createPullRequest([codeNeedsReviewLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(true),
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
  });

  test("waits instead of merging when a step is not passed", async (): Promise<void> => {
    const result = await tryToAutomerge({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(false),
    });

    expect(merge).not.toHaveBeenCalled();
    expect(reschedule).toHaveBeenCalledWith(
      expect.anything(),
      { number: 30 },
      "short",
      undefined,
    );
    expect(result).toEqual({ wasMerged: false, isRescheduled: true });
  });

  test("merges right away when github refuses auto merge because the stale blocked state is already clean", async (): Promise<void> => {
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Pull request Pull request is in clean status",
      ),
    );

    const result = await tryToAutomerge({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(true),
    });

    expect(merge).toHaveBeenCalledTimes(1);
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: true });
  });

  test("waits instead of merging when github reports clean status but a step is not passed", async (): Promise<void> => {
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Pull request Pull request is in clean status",
      ),
    );

    const result = await tryToAutomerge({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(false),
    });

    expect(merge).not.toHaveBeenCalled();
    expect(reschedule).toHaveBeenCalledWith(
      expect.anything(),
      { number: 30 },
      "short",
      undefined,
    );
    expect(result).toEqual({ wasMerged: false, isRescheduled: true });
  });

  test("reschedules when the merge fails after github reports clean status", async (): Promise<void> => {
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Pull request Pull request is in clean status",
      ),
    );
    merge.mockRejectedValueOnce(new Error("Pull Request is not mergeable"));

    const result = await tryToAutomerge({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(true),
    });

    expect(merge).toHaveBeenCalledTimes(1);
    expect(reschedule).toHaveBeenCalledWith(
      expect.anything(),
      { number: 30 },
      "long+timeout",
      undefined,
    );
    expect(result).toEqual({ wasMerged: false, isRescheduled: true });
  });
});
