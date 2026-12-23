import type {
  PullRequestRef,
  ReviewThreadsOctokit,
} from "./fetchUnresolvedReviewThreads.ts";

interface ApproverThreadsQueryResult {
  repository: {
    pullRequest: {
      reviewThreads: {
        pageInfo: { hasNextPage: boolean; endCursor: string | null };
        nodes: {
          id: string;
          isResolved: boolean;
          root: {
            nodes: {
              databaseId: number | null;
              author: { databaseId?: number | bigint | null } | null;
              originalCommit: { oid: string } | null;
            }[];
          };
          latest: {
            nodes: {
              author: { databaseId?: number | bigint | null } | null;
              pullRequestReview: { databaseId: number | null } | null;
            }[];
          };
        }[];
      };
    } | null;
  } | null;
}

const approverThreadsQuery = `
query approverThreads($owner: String!, $repo: String!, $number: Int!, $after: String) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          isResolved
          root: comments(first: 1) {
            nodes {
              databaseId
              author {
                ... on User {
                  databaseId
                }
                ... on Bot {
                  databaseId
                }
              }
              originalCommit {
                oid
              }
            }
          }
          latest: comments(last: 100) {
            nodes {
              author {
                ... on User {
                  databaseId
                }
                ... on Bot {
                  databaseId
                }
              }
              pullRequestReview {
                databaseId
              }
            }
          }
        }
      }
    }
  }
}`;

interface ApproverThread {
  threadId: string;
  rootCommentId: number;
}

export interface Approval {
  approverId: number;
  /** the approving review: a thread it writes in is not settled */
  reviewId: number;
  /** the commit approved: a thread opened on it has had no push since */
  commitId: string | null;
}

/**
 * Open threads the approver started, except:
 * - those the approving review writes in (opens or replies to). Its comments
 *   are the thread's latest, so the last 100 hold them;
 * - those nothing has answered: no one else replied, and no push came between
 *   the thread's opening and the approval. A comment posted on its own right
 *   before approving belongs to another review, but is as unsettled as one
 *   posted in the approval.
 *
 * Matched by the author's numeric id, never by login.
 */
export const fetchApproverThreads = async (
  octokit: ReviewThreadsOctokit,
  { owner, repo, number }: PullRequestRef,
  { approverId, reviewId, commitId }: Approval,
): Promise<ApproverThread[]> => {
  const threads: ApproverThread[] = [];
  let after: string | null = null;

  do {
    const result: ApproverThreadsQueryResult =
      await octokit.graphql<ApproverThreadsQueryResult>(approverThreadsQuery, {
        owner,
        repo,
        number,
        after,
      });

    const reviewThreads = result.repository?.pullRequest?.reviewThreads;
    if (!reviewThreads) {
      throw new Error(`Pull request ${owner}/${repo}#${number} not found`);
    }

    for (const { id, isResolved, root, latest } of reviewThreads.nodes) {
      const rootComment = root.nodes[0];
      if (isResolved) continue;
      if (!rootComment || rootComment.databaseId === null) continue;
      const authorId = rootComment.author?.databaseId;
      if (authorId == null || Number(authorId) !== approverId) continue;
      const writtenInApproval = latest.nodes.some(
        (comment) => comment.pullRequestReview?.databaseId === reviewId,
      );
      if (writtenInApproval) continue;
      const openedOn = rootComment.originalCommit?.oid;
      const pushedSince = openedOn === undefined || openedOn !== commitId;
      const repliedByOther = latest.nodes.some(
        ({ author }) => Number(author?.databaseId) !== approverId,
      );
      if (!pushedSince && !repliedByOther) continue;
      threads.push({ threadId: id, rootCommentId: rootComment.databaseId });
    }

    after = reviewThreads.pageInfo.hasNextPage
      ? reviewThreads.pageInfo.endCursor
      : null;
  } while (after !== null);

  return threads;
};

const RESOLVE_BATCH_SIZE = 50;

const resolveThreads = async (
  octokit: ReviewThreadsOctokit,
  threadIds: string[],
): Promise<void> => {
  for (let start = 0; start < threadIds.length; start += RESOLVE_BATCH_SIZE) {
    const batch = threadIds.slice(start, start + RESOLVE_BATCH_SIZE);
    const variables = batch.map((_, i) => `$t${i}: ID!`).join(", ");
    const mutations = batch
      .map(
        (_, i) =>
          `r${i}: resolveReviewThread(input: { threadId: $t${i} }) { thread { isResolved } }`,
      )
      .join("\n  ");
    await octokit.graphql(
      `mutation resolveApproverThreads(${variables}) {\n  ${mutations}\n}`,
      Object.fromEntries(batch.map((threadId, i) => [`t${i}`, threadId])),
    );
  }
};

/**
 * On an approval, resolves the open threads the approver started and that got
 * an answer, a reply or a push: approving says they are settled. A thread the
 * approving review writes in, or that nothing has answered yet, is still for
 * the author to read, and stays open. Returns the root comment ids of the
 * resolved threads.
 */
export const resolveApproverReviewThreads = async (
  octokit: ReviewThreadsOctokit,
  pullRequest: PullRequestRef,
  approval: Approval,
): Promise<number[]> => {
  const threads = await fetchApproverThreads(octokit, pullRequest, approval);
  if (threads.length === 0) return [];
  await resolveThreads(
    octokit,
    threads.map((thread) => thread.threadId),
  );
  return threads.map((thread) => thread.rootCommentId);
};
