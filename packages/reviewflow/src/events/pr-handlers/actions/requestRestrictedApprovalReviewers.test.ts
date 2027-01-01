import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import { requestRestrictedApprovalReviewers } from "./requestRestrictedApprovalReviewers.ts";

const jane = { id: 42, login: "jane" };
const bob = { id: 43, login: "bob" };
const requestReviewers = vi.fn(() => Promise.resolve({}));

const requestApproval = (
  reviewDeclines: ReviewflowPr["reviewDeclines"],
): Promise<void> =>
  requestRestrictedApprovalReviewers({
    pullRequest: {
      number: 30,
      user: { id: 1, login: "author" },
      requested_reviewers: [],
    } as unknown as PullRequestWithDecentData,
    context: {
      octokit: {
        paginate: () => Promise.resolve([]),
        rest: { pulls: { requestReviewers } },
      },
      repo: (params: object) => params,
    } as unknown as ProbotEvent<"check_run.completed">,
    repoContext: {
      options: { restrictAutoMergeTo: [jane, bob] },
    } as unknown as RepoContext,
    reviewflowPr: { reviewDeclines } as unknown as ReviewflowPr,
  });

describe("requestRestrictedApprovalReviewers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("asks every restricted approver but those who declined", async () => {
    await requestApproval({ [jane.id]: new Date() });

    expect(requestReviewers).toHaveBeenCalledExactlyOnceWith({
      pull_number: 30,
      reviewers: ["bob"],
    });
  });

  test("asks nobody once everyone declined", async () => {
    await requestApproval({ [jane.id]: new Date(), [bob.id]: new Date() });

    expect(requestReviewers).not.toHaveBeenCalled();
  });
});
