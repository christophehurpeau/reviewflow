import { beforeEach, describe, expect, test, vi } from "vitest";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { PullRequestFromRestEndpoint } from "../utils/fetchPr.ts";
import { commentBodyEdited } from "./commentBodyEdited.ts";

const partialUpdateOne = vi.fn(() => Promise.resolve());
const partialUpdateMany = vi.fn(() => Promise.resolve());
const updateComment = vi.fn(() =>
  Promise.resolve({ data: { updated_at: "2026-12-11T10:00:00Z" } }),
);
const appContext = {
  mongoStores: { prs: { partialUpdateOne, partialUpdateMany } },
} as unknown as AppContext;

const defaultOptions = {
  autoMerge: false,
  autoMergeWithSkipCi: false,
  deleteAfterMerge: true,
};

const repoContext = {
  labels: {},
  settings: {
    allowAutoMerge: true,
    defaultBranchProtectionRules: { requiresStatusChecks: true },
  },
  config: {},
  options: {
    prDefaultOptions: defaultOptions,
    labels: {
      roles: {
        "merge/automerge": { name: ":vertical_traffic_light: automerge" },
        "merge/skip-ci": { name: ":vertical_traffic_light: skip-ci" },
      },
    },
  },
  appContext,
} as unknown as RepoContext;

const context = {
  octokit: { rest: { issues: { updateComment } } },
  repo: <T extends object>(params: T) => params,
  payload: {
    repository: { html_url: "https://github.com/reviewflow/reviewflow-test" },
    sender: { id: 302_891, login: "christophehurpeau", type: "User" },
  },
} as unknown as ProbotEvent<"issue_comment.edited">;

const pullRequest = {
  number: 30,
  title: "feat: update README.md",
  labels: [],
} as unknown as PullRequestFromRestEndpoint;

const createCommentBody = (skipCi: boolean): string =>
  `### Options:\n- [ ] <!-- reviewflow-autoMerge -->automerge\n- [${
    skipCi ? "x" : " "
  }] <!-- reviewflow-autoMergeWithSkipCi -->Add \`[skip ci]\` on merge commit\n### Actions:\n`;

describe("commentBodyEdited", (): void => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("refreshes the stored commit message when skip ci is checked", async (): Promise<void> => {
    const reviewflowPrContext = {
      commentBody: createCommentBody(true),
      reviewflowPr: {
        account: { id: 64_312_233 },
        repo: { id: 167_861_157 },
        pr: { number: 30 },
        commentId: 1,
        autoMergeCommitMessage: {
          title: "feat: update README.md (#30)",
          body: "",
        },
      },
    } as unknown as ReviewflowPrContext;

    await commentBodyEdited(
      pullRequest,
      context,
      appContext,
      repoContext,
      reviewflowPrContext,
      [],
    );

    expect(partialUpdateOne).toHaveBeenCalledWith(
      reviewflowPrContext.reviewflowPr,
      {
        $set: {
          autoMergeCommitMessage: {
            title: "feat: update README.md [skip ci] (#30)",
            body: "",
          },
        },
      },
    );
  });
});
