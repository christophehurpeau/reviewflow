import { beforeEach, describe, expect, test, vi } from "vitest";
import { GraphqlResponseError } from "@octokit/graphql";
import type { MergeBy } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { LabelResponse } from "../../../context/initRepoLabels.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestLabels } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { PullRequestFromRestEndpoint } from "../utils/fetchPr.ts";
import { mergeOrEnableGithubAutoMerge } from "./enableGithubAutoMerge.ts";
import {
  tryToAutomerge,
  tryToAutomergeFromReschedule,
} from "./tryToAutomerge.ts";
import { hashAutoApproveLabelOption } from "./utils/restrictedApprobation.ts";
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
const requestReviewers = vi.fn(() => Promise.resolve({}));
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
        pulls: { merge, requestReviewers },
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
    },
    options: { ...defaultAccountOptions },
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
      stepsState: createStepsState(true),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).toHaveBeenCalledWith({
      merge_method: "squash",
      owner: "reviewflow",
      repo: "reviewflow-test",
      pull_number: 30,
      sha: "b8f2e0a6b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8",
      commit_title: "feat: update README.md (#30)",
      commit_message: "",
    });
    expect(result).toEqual({ wasMerged: true });
  });

  test("credits the co-authors of the commits in the squash commit", async (): Promise<void> => {
    const coAuthoredPrContext = createReviewflowPrContext();
    coAuthoredPrContext.reviewflowPr.commitCoAuthors = [
      { name: "Pair", email: "pair@example.com" },
    ];

    await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext: coAuthoredPrContext,
      stepsState: createStepsState(true),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).toHaveBeenCalledWith(
      expect.objectContaining({
        commit_message: "Co-authored-by: Pair <pair@example.com>",
      }),
    );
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
      stepsState: createStepsState(true),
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
      stepsState: createStepsState(true),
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
      stepsState: createStepsState(true),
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

  test("leaves a head whose push is not handled yet to the event of that push", async (): Promise<void> => {
    const reviewflowPrContextOfPreviousHead = createReviewflowPrContext();
    reviewflowPrContextOfPreviousHead.reviewflowPr.headSha = "previous-sha";

    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext: reviewflowPrContextOfPreviousHead,
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false });
  });

  test("neither merges nor reschedules a mergeable pull request whose steps are not passed", async (): Promise<void> => {
    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(false),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false });
  });

  test("does not merge when github reports clean status on enabling auto merge and the steps are not passed", async (): Promise<void> => {
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Pull request Pull request is in clean status",
      ),
    );

    const result = await tryToAutomergeFromReschedule({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(false),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false });
  });

  test("enables auto merge on a blocked pull request whose steps are not passed, github enforcing the protection", async (): Promise<void> => {
    const autoMergeRequest = { enabledBy: { login: "reviewflow-dev[bot]" } };
    graphql.mockResolvedValueOnce({
      enablePullRequestAutoMerge: { pullRequest: { autoMergeRequest } },
    });

    const result = await tryToAutomergeFromReschedule({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(false),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(merge).not.toHaveBeenCalled();
    expect(result).toEqual({
      wasMerged: false,
      mergedRequest: autoMergeRequest,
    });
  });

  test("re-fetches the checks when the stored conclusions have no commit", async (): Promise<void> => {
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

    const reviewflowPrContextWithoutSha = createReviewflowPrContext();
    delete reviewflowPrContextWithoutSha.reviewflowPr.headSha;

    const result = await tryToAutomergeFromReschedule({
      pullRequest: createPullRequest([autoMergeLabel]),
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext: reviewflowPrContextWithoutSha,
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

  test("leaves the new head to its own event when it moved before auto merge could be enabled", async (): Promise<void> => {
    graphql.mockRejectedValueOnce(
      createGraphQLError(
        "enablePullRequestAutoMerge",
        "Failed to add PR #30: expected head oid does not match the current head oid",
      ),
    );

    const result = await tryToAutomergeFromReschedule({
      pullRequest: {
        ...createPullRequest([autoMergeLabel]),
        mergeable_state: "blocked",
      },
      context: createContext(),
      repoContext: createRepoContext(),
      reviewflowPrContext,
      stepsState: createStepsState(true),
      fromRescheduleTime: "short",
      fromRescheduleAttempt: 0,
    });

    expect(createComment).not.toHaveBeenCalled();
    expect(reschedule).not.toHaveBeenCalled();
    expect(result).toEqual({ wasMerged: false });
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

const requesterId = 302_891;
const approverId = 1_234_567;
const reviewflowBot = {
  id: 41_898_282,
  login: "reviewflow-dev[bot]",
  type: "Bot",
};
const autoMergeOptionMarker = "<!-- reviewflow-autoMerge -->";

const mergeBys = new Map<number, MergeBy | undefined>();
const findUserByKey = vi.fn((id: number) =>
  Promise.resolve(
    mergeBys.has(id) ? { _id: id, mergeBy: mergeBys.get(id) } : undefined,
  ),
);
let orgDefaultMergeBy: MergeBy | undefined;
const findOrgByKey = vi.fn((id: number) =>
  Promise.resolve({ _id: id, config: { mergeBy: orgDefaultMergeBy } }),
);
const findOrgMember = vi.fn(() => Promise.resolve(undefined));
const removeLabel = vi.fn(() => Promise.resolve({ data: [] }));
const updateComment = vi.fn(() =>
  Promise.resolve({ data: { updated_at: "2026-12-11T10:00:00Z" } }),
);
const partialUpdateOne = vi.fn(() => Promise.resolve());
const partialUpdateMany = vi.fn(() => Promise.resolve());

const createMergeByContext = (): ProbotEvent<"check_suite.completed"> => {
  const context = createContext();
  Object.assign(context.octokit.rest.issues, { removeLabel, updateComment });
  Object.assign(context.payload, {
    repository: { html_url: "https://github.com/reviewflow/reviewflow-test" },
  });
  return context;
};

const createMergeByRepoContext = (): RepoContext => {
  const repoContext = createRepoContext();
  repoContext.options = {
    ...repoContext.options,
    labels: {
      roles: {
        "merge/automerge": { name: autoMergeLabel.name, color: "#238636" },
      },
      extra: [],
      toRemove: [],
    },
  };
  Object.assign(repoContext.appContext.mongoStores, {
    users: { findByKey: findUserByKey },
    orgs: { findByKey: findOrgByKey },
    orgMembers: { findOne: findOrgMember },
    prs: { partialUpdateOne, partialUpdateMany },
  });
  return repoContext;
};

const createMergeByReviewflowPrContext = ({
  autoMergeRequestedBy,
  approved = [],
  commitNotes,
}: {
  autoMergeRequestedBy?: { id: number; login: string };
  approved?: { id: number; login: string; type: string }[];
  commitNotes?: string;
}): ReviewflowPrContext => {
  const reviewflowPrContext = createReviewflowPrContext();
  reviewflowPrContext.commentBody = `${
    commitNotes ? `### Commits Notes:\n\n${commitNotes}\n\n` : ""
  }### Options:\n- [x] ${autoMergeOptionMarker}automerge\n### Actions:\n`;
  Object.assign(reviewflowPrContext.reviewflowPr, {
    account: { id: 64_312_233 },
    repo: { id: 167_861_157 },
    pr: { number: 30 },
    commentId: 99,
  });
  reviewflowPrContext.reviewflowPr.reviews.approved = approved;
  if (autoMergeRequestedBy) {
    reviewflowPrContext.reviewflowPr.autoMergeRequestedBy =
      autoMergeRequestedBy;
  }
  return reviewflowPrContext;
};

const createBotPullRequest = (): PullRequestFromRestEndpoint =>
  ({
    ...createPullRequest([autoMergeLabel]),
    user: { id: 29_139_614, login: "renovate[bot]", type: "Bot" },
  }) as unknown as PullRequestFromRestEndpoint;

const createPullRequestWithAutoMerge = ({
  enabledBy,
  commitTitle,
  commitMessage = "* feat: update README.md",
}: {
  enabledBy: { id: number; login: string; type: string };
  commitTitle: string | null;
  commitMessage?: string;
}): PullRequestFromRestEndpoint =>
  ({
    ...createPullRequest([autoMergeLabel]),
    mergeable_state: "blocked",
    auto_merge: {
      enabled_by: enabledBy,
      merge_method: "squash",
      commit_title: commitTitle,
      commit_message: commitMessage,
    },
  }) as unknown as PullRequestFromRestEndpoint;

const requester = { id: requesterId, login: "christophehurpeau" };
const requesterAsUser = { ...requester, type: "User" };
const approver = { id: approverId, login: "approver", type: "User" };

const expectRefusedComment = (marker: string, login: string): void => {
  expect(createComment).toHaveBeenCalledWith(
    expect.objectContaining({
      issue_number: 30,
      body: expect.stringContaining(marker),
    }),
  );
  expect(createComment).toHaveBeenCalledWith(
    expect.objectContaining({
      body: expect.stringContaining(`@${login} `),
    }),
  );
  expect(createComment).toHaveBeenCalledWith(
    expect.objectContaining({
      body: expect.stringContaining("```\nfeat: update README.md (#30)\n```"),
    }),
  );
};

const expectRequestRemoved = (): void => {
  expect(removeLabel).toHaveBeenCalledWith(
    expect.objectContaining({ issue_number: 30, name: autoMergeLabel.name }),
  );
  expect(updateComment).toHaveBeenCalledWith(
    expect.objectContaining({
      comment_id: 99,
      // no checkbox at all when the author merges themselves
      body: expect.not.stringContaining(`[x] ${autoMergeOptionMarker}`),
    }),
  );
  expect(partialUpdateOne).toHaveBeenCalledWith(expect.anything(), {
    $unset: { autoMergeRequestedBy: true },
  });
};

describe("tryToAutomerge with the merge by setting", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
    mergeBys.clear();
    orgDefaultMergeBy = undefined;
  });

  describe("automerge requested from the label or the checkbox", (): void => {
    test.each<[string, MergeBy | undefined]>([
      ["reviewflow", "reviewflow"],
      ["not chosen", undefined],
    ])(
      "merges in reviewflow's name when the requester's setting is %s",
      async (_name, mergeBy): Promise<void> => {
        mergeBys.set(requesterId, mergeBy);

        const result = await tryToAutomerge({
          pullRequest: createPullRequest([autoMergeLabel]),
          context: createMergeByContext(),
          repoContext: createMergeByRepoContext(),
          reviewflowPrContext: createMergeByReviewflowPrContext({
            autoMergeRequestedBy: requester,
          }),
          stepsState: createStepsState(true),
          user: requesterAsUser,
        });

        expect(findUserByKey).toHaveBeenCalledWith(requesterId);
        expect(merge).toHaveBeenCalledTimes(1);
        expect(createComment).not.toHaveBeenCalled();
        expect(removeLabel).not.toHaveBeenCalled();
        expect(result).toEqual({ wasMerged: true });
      },
    );

    test("follows the org default when the requester chose nothing", async (): Promise<void> => {
      orgDefaultMergeBy = "self";

      const result = await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
        }),
        stepsState: createStepsState(true),
        user: requesterAsUser,
      });

      expect(findOrgMember).toHaveBeenCalledWith({
        "org.id": 64_312_233,
        "user.id": requesterId,
      });
      expect(merge).not.toHaveBeenCalled();
      expectRequestRemoved();
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("refuses, removes the request and comments once when the requester merges themselves", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");

      const result = await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
        }),
        stepsState: createStepsState(true),
        user: requesterAsUser,
      });

      expect(merge).not.toHaveBeenCalled();
      expect(graphql).not.toHaveBeenCalled();
      expect(reschedule).not.toHaveBeenCalled();
      expectRequestRemoved();
      expectRefusedComment(
        "<!-- reviewflow-merge-by-self-requested -->",
        requester.login,
      );
      expect(createComment).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.not.stringContaining("Commit body"),
        }),
      );
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("quotes the expected commit body when reviewflow has commit notes", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");

      await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
          commitNotes: "Breaking Changes:\n- drop node 20 (abc123)",
        }),
        stepsState: createStepsState(true),
        user: requesterAsUser,
      });

      expect(createComment).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.stringContaining(
            "Commit body:\n```\nBREAKING CHANGE: drop node 20 \n```",
          ),
        }),
      );
    });

    test("does not comment again when the refusal comment is already there", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");
      listComments.mockReturnValueOnce([
        {
          user: { login: "reviewflow-dev[bot]", type: "Bot" },
          body: "<!-- reviewflow-merge-by-self-requested -->\n@christophehurpeau",
        },
      ]);

      await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
        }),
        stepsState: createStepsState(true),
        user: requesterAsUser,
      });

      expect(merge).not.toHaveBeenCalled();
      expect(createComment).not.toHaveBeenCalled();
    });

    test("merges a pull request labeled before the requester was recorded, whoever sends the event", async (): Promise<void> => {
      mergeBys.set(approverId, "self");

      const result = await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({}),
        stepsState: createStepsState(true),
        user: approver,
      });

      expect(findUserByKey).not.toHaveBeenCalled();
      expect(merge).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ wasMerged: true });
    });

    test("follows the requester's setting, not the one of the approval sender", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");
      mergeBys.set(approverId, "reviewflow");

      const result = await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
          approved: [approver],
        }),
        stepsState: createStepsState(true),
        user: approver,
      });

      expect(merge).not.toHaveBeenCalled();
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("merges when the requester lets reviewflow merge, even if the approval sender merges themselves", async (): Promise<void> => {
      mergeBys.set(requesterId, "reviewflow");
      mergeBys.set(approverId, "self");

      const result = await tryToAutomerge({
        pullRequest: createPullRequest([autoMergeLabel]),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
          approved: [approver],
        }),
        stepsState: createStepsState(true),
        user: approver,
      });

      expect(merge).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ wasMerged: true });
    });
  });

  describe("auto-merge enabled on github by a human", (): void => {
    test.each<[string, string | null]>([
      ["the expected commit title", "feat: update README.md (#30)"],
      ["no commit title, github's default", null],
    ])(
      "leaves the auto-merge of someone merging themselves with %s",
      async (_name, commitTitle): Promise<void> => {
        mergeBys.set(requesterId, "self");

        const result = await tryToAutomerge({
          pullRequest: createPullRequestWithAutoMerge({
            enabledBy: requesterAsUser,
            commitTitle,
          }),
          context: createMergeByContext(),
          repoContext: createMergeByRepoContext(),
          reviewflowPrContext: createMergeByReviewflowPrContext({
            autoMergeRequestedBy: requester,
          }),
          stepsState: createStepsState(true),
        });

        expect(graphql).not.toHaveBeenCalled();
        expect(merge).not.toHaveBeenCalled();
        expect(createComment).not.toHaveBeenCalled();
        expect(removeLabel).not.toHaveBeenCalled();
        expect(result).toEqual({
          wasMerged: false,
          mergedRequest: { enabledBy: requesterAsUser },
        });
      },
    );

    test("disables a non conforming auto-merge of someone merging themselves, without enabling it again", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");

      const result = await tryToAutomerge({
        pullRequest: createPullRequestWithAutoMerge({
          enabledBy: requesterAsUser,
          commitTitle: "feat: update README (#30)",
        }),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
        }),
        stepsState: createStepsState(true),
      });

      expect(graphql).toHaveBeenCalledTimes(1);
      expect(graphql).toHaveBeenCalledWith(
        expect.stringContaining("disablePullRequestAutoMerge"),
        { pullRequestId: "MDExOlB1bGxSZXF1ZXN0MzI0NjA5ODUw" },
      );
      expect(merge).not.toHaveBeenCalled();
      expectRequestRemoved();
      expectRefusedComment(
        "<!-- reviewflow-merge-by-self-auto-merge-not-conforming -->",
        requester.login,
      );
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("compares the commit body when reviewflow has commit notes", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");

      const result = await tryToAutomerge({
        pullRequest: createPullRequestWithAutoMerge({
          enabledBy: requesterAsUser,
          commitTitle: "feat: update README.md (#30)",
        }),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
          commitNotes: "Breaking Changes:\n- drop node 20 (abc123)",
        }),
        stepsState: createStepsState(true),
      });

      expect(graphql).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("keeps github's default body when reviewflow has co-authors but no commit notes", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");
      const reviewflowPrContextWithCoAuthors = createMergeByReviewflowPrContext(
        { autoMergeRequestedBy: requester },
      );
      reviewflowPrContextWithCoAuthors.reviewflowPr.commitCoAuthors = [
        { name: "Pair", email: "pair@example.com" },
      ];

      const result = await tryToAutomerge({
        pullRequest: createPullRequestWithAutoMerge({
          enabledBy: requesterAsUser,
          commitTitle: null,
        }),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: reviewflowPrContextWithCoAuthors,
        stepsState: createStepsState(true),
      });

      expect(graphql).not.toHaveBeenCalled();
      expect(result).toEqual({
        wasMerged: false,
        mergedRequest: { enabledBy: requesterAsUser },
      });
    });

    test("decides on the setting of who enabled auto-merge, not of the requester", async (): Promise<void> => {
      mergeBys.set(requesterId, "self");
      mergeBys.set(approverId, "reviewflow");

      const result = await tryToAutomerge({
        pullRequest: createPullRequestWithAutoMerge({
          enabledBy: approver,
          commitTitle: "feat: update README (#30)",
        }),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          autoMergeRequestedBy: requester,
        }),
        stepsState: createStepsState(true),
      });

      expect(graphql).toHaveBeenCalledTimes(2);
      expect(createComment).not.toHaveBeenCalled();
      expect(result).toEqual({
        wasMerged: false,
        mergedRequest: { enabledBy: approver },
      });
    });

    test.each<[string, MergeBy | undefined]>([
      ["reviewflow", "reviewflow"],
      ["not chosen", undefined],
    ])(
      "enables a non conforming auto-merge again in reviewflow's name when the setting is %s",
      async (_name, mergeBy): Promise<void> => {
        mergeBys.set(requesterId, mergeBy);

        await tryToAutomerge({
          pullRequest: createPullRequestWithAutoMerge({
            enabledBy: requesterAsUser,
            commitTitle: "feat: update README (#30)",
          }),
          context: createMergeByContext(),
          repoContext: createMergeByRepoContext(),
          reviewflowPrContext: createMergeByReviewflowPrContext({
            autoMergeRequestedBy: requester,
          }),
          stepsState: createStepsState(true),
        });

        expect(graphql).toHaveBeenNthCalledWith(
          1,
          expect.stringContaining("disablePullRequestAutoMerge"),
          expect.anything(),
        );
        expect(graphql).toHaveBeenNthCalledWith(
          2,
          expect.stringContaining("enablePullRequestAutoMerge"),
          expect.objectContaining({
            commitHeadline: "feat: update README.md (#30)",
          }),
        );
        expect(createComment).not.toHaveBeenCalled();
      },
    );
  });

  describe("pull request opened by a bot", (): void => {
    test("waits for an approval instead of merging", async (): Promise<void> => {
      const result = await tryToAutomerge({
        pullRequest: createBotPullRequest(),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({}),
        stepsState: createStepsState(true),
      });

      expect(merge).not.toHaveBeenCalled();
      expect(graphql).not.toHaveBeenCalled();
      expect(reschedule).not.toHaveBeenCalled();
      expect(result).toEqual({ wasMerged: false, isWaitingForApproval: true });
    });

    test("does not enable auto-merge when opened, before an approval", async (): Promise<void> => {
      const result = await mergeOrEnableGithubAutoMerge(
        { ...createBotPullRequest(), mergeable_state: "blocked" },
        createMergeByContext(),
        createMergeByRepoContext(),
        createMergeByReviewflowPrContext({}),
        { id: 29_139_614, login: "renovate[bot]", type: "Bot" },
        true,
      );

      expect(graphql).not.toHaveBeenCalled();
      expect(reschedule).not.toHaveBeenCalled();
      expect(result).toEqual({ wasMerged: false, isWaitingForApproval: true });
    });

    test.each(["blocked", "unknown"])(
      "neither enables auto-merge nor reschedules from a reschedule before an approval, with a %s mergeable state",
      async (mergeableState): Promise<void> => {
        const result = await tryToAutomergeFromReschedule({
          pullRequest: {
            ...createBotPullRequest(),
            mergeable_state: mergeableState,
          },
          context: createMergeByContext(),
          repoContext: createMergeByRepoContext(),
          reviewflowPrContext: createMergeByReviewflowPrContext({}),
          fromRescheduleTime: "short",
          fromRescheduleAttempt: 0,
        });

        expect(merge).not.toHaveBeenCalled();
        expect(graphql).not.toHaveBeenCalled();
        expect(reschedule).not.toHaveBeenCalled();
        expect(result).toEqual({
          wasMerged: false,
          isWaitingForApproval: true,
        });
      },
    );

    describe("approved by reviewflow alone under restrictAutoMergeTo", (): void => {
      const autoApproveLabel = createLabel(
        1,
        ":white_check_mark: bot approval",
      );

      const tryToAutomergeTargeting = (baseRef: string) => {
        const repoContext = createMergeByRepoContext();
        Object.assign(repoContext.options, {
          restrictAutoMergeTo: [{ id: 302_891, login: "christophehurpeau" }],
          autoApproveLabel: {
            authors: [{ id: 29_139_614, login: "renovate[bot]" }],
          },
        });
        Object.assign(repoContext.labels, {
          "review/auto-approve": autoApproveLabel,
        });
        const reviewflowPrContextApprovedForHead =
          createMergeByReviewflowPrContext({ approved: [reviewflowBot] });
        Object.assign(reviewflowPrContextApprovedForHead.reviewflowPr, {
          autoApprovedHeadSha: headSha,
          autoApprovedOption: hashAutoApproveLabelOption(
            repoContext.options.autoApproveLabel!,
          ),
        });
        const pullRequest = {
          ...createPullRequest([autoMergeLabel, autoApproveLabel]),
          user: createBotPullRequest().user,
          mergeable_state: "blocked",
        };
        pullRequest.base.ref = baseRef;
        pullRequest.base.repo.default_branch = "main";

        return tryToAutomergeFromReschedule({
          pullRequest,
          context: createMergeByContext(),
          repoContext,
          reviewflowPrContext: reviewflowPrContextApprovedForHead,
          fromRescheduleTime: "short",
          fromRescheduleAttempt: 0,
        });
      };

      test("enables auto-merge on the head reviewflow checked for the default branch", async (): Promise<void> => {
        const autoMergeRequest = { enabledBy: { login: reviewflowBot.login } };
        graphql.mockResolvedValueOnce({
          enablePullRequestAutoMerge: { pullRequest: { autoMergeRequest } },
        });

        await expect(tryToAutomergeTargeting("main")).resolves.toEqual({
          wasMerged: false,
          mergedRequest: autoMergeRequest,
        });
      });

      test("waits for the restricted approval once the pull request targets another branch", async (): Promise<void> => {
        await expect(tryToAutomergeTargeting("release")).resolves.toEqual({
          wasMerged: false,
          isWaitingForRestrictedApproval: true,
        });
        expect(graphql).not.toHaveBeenCalled();
      });

      test("leaves the review requests of a pull request the label may approve to the checks", async (): Promise<void> => {
        await tryToAutomergeTargeting("release");

        expect(requestReviewers).not.toHaveBeenCalled();
      });
    });

    test("enables auto-merge in reviewflow's name once reviewflow approved", async (): Promise<void> => {
      const autoMergeRequest = { enabledBy: { login: reviewflowBot.login } };
      graphql.mockResolvedValueOnce({
        enablePullRequestAutoMerge: { pullRequest: { autoMergeRequest } },
      });

      const result = await tryToAutomergeFromReschedule({
        pullRequest: { ...createBotPullRequest(), mergeable_state: "blocked" },
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          approved: [reviewflowBot],
        }),
        fromRescheduleTime: "short",
        fromRescheduleAttempt: 0,
      });

      expect(graphql).toHaveBeenCalledWith(
        expect.stringContaining("expectedHeadOid: $expectedHeadOid"),
        expect.objectContaining({
          expectedHeadOid: headSha,
          commitHeadline: "feat: update README.md (#30)",
        }),
      );
      expect(reschedule).not.toHaveBeenCalled();
      expect(result).toEqual({
        wasMerged: false,
        mergedRequest: autoMergeRequest,
      });
    });

    test("credits the human approver in the squash commit", async (): Promise<void> => {
      mergeBys.set(approverId, "reviewflow");

      await tryToAutomerge({
        pullRequest: createBotPullRequest(),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          approved: [reviewflowBot, approver],
        }),
        stepsState: createStepsState(true),
        user: approver,
      });

      expect(merge).toHaveBeenCalledWith(
        expect.objectContaining({
          commit_message: `Co-authored-by: approver <${approverId}+approver@users.noreply.github.com>`,
        }),
      );
    });

    test("merges when only reviewflow approved", async (): Promise<void> => {
      const result = await tryToAutomerge({
        pullRequest: createBotPullRequest(),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          approved: [reviewflowBot],
        }),
        stepsState: createStepsState(true),
        user: reviewflowBot,
      });

      expect(findUserByKey).not.toHaveBeenCalled();
      expect(merge).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ wasMerged: true });
    });

    test.each<[string, MergeBy | undefined]>([
      ["reviewflow", "reviewflow"],
      ["not chosen", undefined],
    ])(
      "merges in reviewflow's name when the human approver's setting is %s",
      async (_name, mergeBy): Promise<void> => {
        mergeBys.set(approverId, mergeBy);

        const result = await tryToAutomerge({
          pullRequest: createBotPullRequest(),
          context: createMergeByContext(),
          repoContext: createMergeByRepoContext(),
          reviewflowPrContext: createMergeByReviewflowPrContext({
            approved: [reviewflowBot, approver],
          }),
          stepsState: createStepsState(true),
          user: approver,
        });

        expect(findUserByKey).toHaveBeenCalledWith(approverId);
        expect(merge).toHaveBeenCalledTimes(1);
        expect(createComment).not.toHaveBeenCalled();
        expect(result).toEqual({ wasMerged: true });
      },
    );

    test("does not merge and comments to the human approver merging themselves, keeping the label", async (): Promise<void> => {
      mergeBys.set(approverId, "self");

      const result = await tryToAutomerge({
        pullRequest: createBotPullRequest(),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext: createMergeByReviewflowPrContext({
          approved: [reviewflowBot, approver],
        }),
        stepsState: createStepsState(true),
        user: approver,
      });

      expect(merge).not.toHaveBeenCalled();
      expect(graphql).not.toHaveBeenCalled();
      expect(removeLabel).not.toHaveBeenCalled();
      expect(updateComment).not.toHaveBeenCalled();
      expectRefusedComment(
        "<!-- reviewflow-merge-by-self-approved -->",
        approver.login,
      );
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });

    test("decides on the last human approval", async (): Promise<void> => {
      mergeBys.set(approverId, "self");
      mergeBys.set(requesterId, "reviewflow");
      const reviewflowPrContext = createMergeByReviewflowPrContext({
        approved: [approver, requesterAsUser],
      });
      reviewflowPrContext.reviewflowPr.reviews.reviewed = [
        {
          id: approverId,
          login: approver.login,
          endedAt: new Date("2026-12-11T10:00:00Z"),
        },
        {
          id: requesterId,
          login: requester.login,
          endedAt: new Date("2026-12-11T09:00:00Z"),
        },
      ];

      const result = await tryToAutomerge({
        pullRequest: createBotPullRequest(),
        context: createMergeByContext(),
        repoContext: createMergeByRepoContext(),
        reviewflowPrContext,
        stepsState: createStepsState(true),
        user: requesterAsUser,
      });

      expect(merge).not.toHaveBeenCalled();
      expect(result).toEqual({ wasMerged: false, wasRefused: true });
    });
  });
});
