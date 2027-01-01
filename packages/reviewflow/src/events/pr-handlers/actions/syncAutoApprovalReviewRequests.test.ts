import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewerRequest, ReviewflowPr } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { createEmptyReviews } from "../utils/groupReviewsWithState.ts";
import { syncAutoApprovalReviewRequests } from "./syncAutoApprovalReviewRequests.ts";
import { hashAutoApproveLabelOption } from "./utils/restrictedApprobation.ts";

const headSha = "b8f2e0a6b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8";
const chris = { id: 302_891, login: "christophehurpeau" };
const other = { id: 2, login: "other" };
const renovate = { id: 29_139_614, login: "renovate[bot]", type: "Bot" };
const reviewflowBot = { id: 41_898_282, login: "reviewflow-dev[bot]" };
const autoApproveLabel = { id: 1, name: ":white_check_mark: bot approval" };

const requestReviewers = vi.fn(() => Promise.resolve({}));
const findPr = vi.fn();
const removeRequestedReviewers = vi.fn(() => Promise.resolve({}));

const context = {
  octokit: { rest: { pulls: { requestReviewers, removeRequestedReviewers } } },
  log: { error: vi.fn() },
  repo: (object: object) => ({
    owner: "reviewflow",
    repo: "reviewflow-test",
    ...object,
  }),
} as unknown as ProbotEvent<"check_run.completed">;

const createRepoContext = (approvers: (typeof chris)[]): RepoContext =>
  ({
    appContext: { mongoStores: { prs: { findByKey: findPr } } },
    options: {
      ...defaultAccountOptions,
      restrictAutoMergeTo: approvers,
      autoReviewers: approvers,
      autoApproveLabel: { authors: [renovate] },
    },
    labels: { "review/auto-approve": autoApproveLabel },
  }) as unknown as RepoContext;

const pendingCheck = { name: "build", conclusion: null };
const passedCheck = { name: "build", conclusion: "success" };

interface Scenario {
  author?: typeof renovate;
  isAutoApprovedForHead?: boolean;
  isAutoApproveLabelChecked?: boolean;
  check?: typeof pendingCheck | typeof passedCheck;
  requested?: (typeof chris)[];
  reviewRequested?: ReviewerRequest[];
  approvers?: (typeof chris)[];
  reviewDeclines?: ReviewflowPr["reviewDeclines"];
}

const sync = ({
  author = renovate,
  isAutoApprovedForHead = false,
  isAutoApproveLabelChecked = true,
  check = passedCheck,
  requested = [],
  reviewRequested = [],
  approvers = [chris],
  reviewDeclines,
}: Scenario): Promise<void> => {
  // stored after the pull request was loaded
  findPr.mockResolvedValue({ reviewDeclines });
  const reviewflowPrContext = {
    reviewflowPr: {
      reviews: {
        ...createEmptyReviews(),
        reviewRequested,
        approved: isAutoApprovedForHead ? [reviewflowBot] : [],
      },
      autoApprovedHeadSha: isAutoApprovedForHead ? headSha : undefined,
      autoApprovedOption: hashAutoApproveLabelOption({ authors: [renovate] }),
      autoApproveLabelCheckedHeadSha: isAutoApproveLabelChecked
        ? headSha
        : undefined,
      checksConclusion: { 1: check },
      statusesConclusion: {},
    },
  } as unknown as ReviewflowPrContext;

  const pullRequest = {
    number: 30,
    state: "open",
    draft: false,
    user: author,
    labels: [autoApproveLabel],
    head: { sha: headSha },
    base: { ref: "main", repo: { default_branch: "main" } },
    requested_reviewers: requested,
    requested_teams: [],
  } as unknown as PullRequestWithDecentData;

  return syncAutoApprovalReviewRequests({
    pullRequest,
    context,
    repoContext: createRepoContext(approvers),
    reviewflowPrContext,
  });
};

describe("syncAutoApprovalReviewRequests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("asks nobody while the checks of the head are pending", async () => {
    await sync({ check: pendingCheck });

    expect(requestReviewers).not.toHaveBeenCalled();
  });

  test("asks nobody before the bot checked the auto-approve label", async () => {
    await sync({ isAutoApproveLabelChecked: false });

    expect(requestReviewers).not.toHaveBeenCalled();
    expect(findPr).not.toHaveBeenCalled();
  });

  test("asks nobody once the checks passed while the approval holds", async () => {
    await sync({ isAutoApprovedForHead: true });

    expect(requestReviewers).not.toHaveBeenCalled();
    expect(removeRequestedReviewers).not.toHaveBeenCalled();
  });

  test("asks the restricted approver once the checks passed without the approval", async () => {
    await sync({});

    expect(requestReviewers).toHaveBeenCalledWith(
      expect.objectContaining({ pull_number: 30, reviewers: [chris.login] }),
    );
  });

  test("asks the others when a restricted approver declined", async () => {
    await sync({
      approvers: [chris, other],
      reviewDeclines: { [chris.id]: new Date() },
    });

    expect(requestReviewers).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ reviewers: [other.login] }),
    );
  });

  test("asks nobody once the only approver declined", async () => {
    await sync({ reviewDeclines: { [chris.id]: new Date() } });

    expect(requestReviewers).not.toHaveBeenCalled();
  });

  test("withdraws the request reviewflow made once the approval holds again", async () => {
    await sync({
      isAutoApprovedForHead: true,
      check: pendingCheck,
      requested: [chris],
      reviewRequested: [{ ...chris, isRequestedByThisBot: true }],
    });

    expect(removeRequestedReviewers).toHaveBeenCalledWith(
      expect.objectContaining({ pull_number: 30, reviewers: [chris.login] }),
    );
  });

  test("keeps a request a person made, even of a reviewer reviewflow would ask", async () => {
    await sync({
      isAutoApprovedForHead: true,
      requested: [chris, other],
      reviewRequested: [chris, other],
    });

    expect(removeRequestedReviewers).not.toHaveBeenCalled();
  });

  test("leaves the pull requests of other authors alone", async () => {
    await sync({ author: { ...renovate, id: 1, login: "someone" } });

    expect(requestReviewers).not.toHaveBeenCalled();
  });
});
