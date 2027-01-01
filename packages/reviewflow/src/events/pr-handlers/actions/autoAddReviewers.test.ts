import { beforeEach, describe, expect, test, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import { autoAddReviewers } from "./autoAddReviewers.ts";

const jane = { id: 42, login: "jane" };
const bob = { id: 43, login: "bob" };
const requestReviewers = vi.fn(() => Promise.resolve({}));
const findPr = vi.fn();

const addReviewers = (
  storedDeclines: ReviewflowPr["reviewDeclines"],
  requested: (typeof jane)[] = [],
): Promise<void> => {
  findPr.mockResolvedValue({ reviewDeclines: storedDeclines });
  return autoAddReviewers({
    pullRequest: {
      number: 30,
      user: { id: 1, login: "author" },
      requested_reviewers: requested,
    } as unknown as PullRequestWithDecentData,
    context: {
      octokit: { rest: { pulls: { requestReviewers } } },
      pullRequest: (params: object) => params,
    } as unknown as ProbotEvent<"pull_request.ready_for_review">,
    repoContext: {
      appContext: { mongoStores: { prs: { findByKey: findPr } } },
      options: { autoReviewers: [jane, bob] },
    } as unknown as RepoContext,
    // loaded before the declines were stored
    reviewflowPr: { _id: "pr-id" } as unknown as ReviewflowPr,
  });
};

describe("autoAddReviewers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("asks every auto reviewer but those who declined", async () => {
    await addReviewers({ [jane.id]: new Date() });

    expect(requestReviewers).toHaveBeenCalledExactlyOnceWith({
      pull_number: 30,
      reviewers: ["bob"],
    });
  });

  test("asks nobody once everyone declined", async () => {
    await addReviewers({ [jane.id]: new Date(), [bob.id]: new Date() });

    expect(requestReviewers).not.toHaveBeenCalled();
  });

  test("asks every auto reviewer without a decline", async () => {
    await addReviewers(undefined);

    expect(requestReviewers).toHaveBeenCalledExactlyOnceWith({
      pull_number: 30,
      reviewers: ["jane", "bob"],
    });
  });

  test("reads no decline when there is nobody to ask", async () => {
    await addReviewers(undefined, [jane, bob]);

    expect(findPr).not.toHaveBeenCalled();
    expect(requestReviewers).not.toHaveBeenCalled();
  });
});
