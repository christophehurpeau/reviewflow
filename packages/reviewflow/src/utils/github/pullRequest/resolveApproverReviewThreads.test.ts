import { describe, expect, test, vi } from "vitest";
import { resolveApproverReviewThreads } from "./resolveApproverReviewThreads.ts";

interface NodeOptions {
  isResolved?: boolean;
  authorId?: number | bigint | null;
  /** review of the root comment */
  reviewId?: number;
  /** reviews of the replies, in order */
  replyReviewIds?: number[];
}

const node = (
  id: number,
  {
    isResolved = false,
    authorId = 42,
    reviewId = 1,
    replyReviewIds = [],
  }: NodeOptions = {},
) => ({
  id: `T_${id}`,
  isResolved,
  root: {
    nodes: [
      {
        databaseId: id,
        author: authorId === null ? null : { databaseId: authorId },
      },
    ],
  },
  latest: {
    nodes: [reviewId, ...replyReviewIds].map((databaseId) => ({
      pullRequestReview: { databaseId },
    })),
  },
});

const page = (nodes: ReturnType<typeof node>[], endCursor: string | null) => ({
  repository: {
    pullRequest: {
      reviewThreads: {
        pageInfo: { hasNextPage: endCursor !== null, endCursor },
        nodes,
      },
    },
  },
});

const pullRequest = { owner: "o", repo: "r", number: 1 };
const approval = { approverId: 42, reviewId: 9 };

describe("resolveApproverReviewThreads", () => {
  test("resolves the approver's open threads the approval does not write in, across pages", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValueOnce(
        page(
          [
            node(1),
            node(2, { isResolved: true }),
            node(3, { replyReviewIds: [5, 6] }),
            node(4, { authorId: 7 }),
            node(5, { reviewId: 9 }),
            node(6, { authorId: null }),
            node(8, { replyReviewIds: [5, 9] }),
          ],
          "cursor-1",
        ),
      )
      .mockResolvedValueOnce(page([node(7, { authorId: 42n })], null))
      .mockResolvedValueOnce({});

    expect(
      await resolveApproverReviewThreads({ graphql }, pullRequest, approval),
    ).toEqual([1, 3, 7]);

    expect(graphql).toHaveBeenCalledTimes(3);
    expect(graphql.mock.calls[1]?.[1]).toMatchObject({ after: "cursor-1" });
    const [mutation, variables] = graphql.mock.calls[2]!;
    expect(mutation).toContain("r0: resolveReviewThread");
    expect(mutation).toContain("r2: resolveReviewThread");
    expect(variables).toEqual({ t0: "T_1", t1: "T_3", t2: "T_7" });
  });

  test("sends no mutation when no thread matches", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValue(page([node(1, { authorId: 7 })], null));

    expect(
      await resolveApproverReviewThreads({ graphql }, pullRequest, approval),
    ).toEqual([]);
    expect(graphql).toHaveBeenCalledTimes(1);
  });

  test("resolves in batches of 50", async () => {
    const nodes = Array.from({ length: 51 }, (_, i) => node(i + 1));
    const graphql = vi
      .fn()
      .mockResolvedValueOnce(page(nodes, null))
      .mockResolvedValue({});

    expect(
      await resolveApproverReviewThreads({ graphql }, pullRequest, approval),
    ).toHaveLength(51);
    expect(graphql).toHaveBeenCalledTimes(3);
    expect(Object.keys(graphql.mock.calls[1]![1])).toHaveLength(50);
    expect(graphql.mock.calls[2]![1]).toEqual({ t0: "T_51" });
  });

  test("throws when the pull request is not found", async () => {
    const graphql = vi
      .fn()
      .mockResolvedValue({ repository: { pullRequest: null } });

    await expect(
      resolveApproverReviewThreads({ graphql }, pullRequest, approval),
    ).rejects.toThrow("not found");
  });
});
