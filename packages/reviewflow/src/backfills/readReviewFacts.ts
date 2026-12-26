import { GraphqlResponseError } from "@octokit/graphql";
import type { ReviewThreadsOctokit } from "../utils/github/pullRequest/fetchUnresolvedReviewThreads.ts";
import type { SubmittedReview } from "../utils/github/pullRequest/reviewDates.ts";
import type { RateLimitState } from "./backfillRepositories.ts";

export type GraphqlOctokit = Pick<ReviewThreadsOctokit, "graphql">;

interface AccountNode {
  __typename: string;
  login: string;
  databaseId?: number | null;
}

interface PullRequestNode {
  number: number;
  createdAt: string;
  author: AccountNode | null;
  readyEvents: { nodes: { createdAt: string }[] };
  reviews: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: {
      state: string;
      submittedAt: string | null;
      commit: { oid: string } | null;
      author: AccountNode | null;
    }[];
  };
}

interface ReviewFactsQueryResult {
  rateLimit: RateLimitState;
  repository:
    | ({ databaseId: number } & Record<
        `pr${number}`,
        PullRequestNode | null | undefined
      >)
    | null;
}

const reviewFactsFragments = `
fragment account on Actor {
  __typename
  login
  ... on User {
    databaseId
  }
  ... on Bot {
    databaseId
  }
}

fragment reviewFacts on PullRequest {
  number
  createdAt
  author {
    ...account
  }
  readyEvents: timelineItems(last: 1, itemTypes: [READY_FOR_REVIEW_EVENT, REOPENED_EVENT]) {
    nodes {
      ... on ReadyForReviewEvent {
        createdAt
      }
      ... on ReopenedEvent {
        createdAt
      }
    }
  }
}

fragment reviewsPage on PullRequestReviewConnection {
  pageInfo {
    hasNextPage
    endCursor
  }
  nodes {
    state
    submittedAt
    commit {
      oid
    }
    author {
      ...account
    }
  }
}`;

interface PullRequestPage {
  number: number;
  /** the reviews after this cursor, from the first one when `null` */
  after: string | null;
}

const buildReviewFactsQuery = (pages: readonly PullRequestPage[]): string => `
query reviewFacts($owner: String!, $repo: String!) {
  rateLimit {
    limit
    remaining
  }
  repository(owner: $owner, name: $repo) {
    databaseId
    ${pages
      .map(
        ({ number, after }) =>
          `pr${number}: pullRequest(number: ${number}) { ...reviewFacts reviews(first: 100, after: ${JSON.stringify(after)}) { ...reviewsPage } }`,
      )
      .join("\n    ")}
  }
}
${reviewFactsFragments}`;

/**
 * A pull request github no longer has makes the whole request an error, which
 * still carries the answer for the others.
 */
const queryReviewFacts = async (
  octokit: GraphqlOctokit,
  fullName: string,
  pages: readonly PullRequestPage[],
): Promise<ReviewFactsQueryResult> => {
  const [owner, repo] = fullName.split("/") as [string, string];
  try {
    return await octokit.graphql<ReviewFactsQueryResult>(
      buildReviewFactsQuery(pages),
      { owner, repo },
    );
  } catch (error) {
    if (
      error instanceof GraphqlResponseError &&
      error.data?.repository &&
      error.errors?.every(({ type }) => type === "NOT_FOUND")
    ) {
      return error.data as ReviewFactsQueryResult;
    }
    throw error;
  }
};

/** the rest api, which the webhooks go by, ends the login of an app with `[bot]` */
const toRestLogin = ({ __typename: type, login }: AccountNode): string =>
  type === "Bot" ? `${login}[bot]` : login;

const toSubmittedReviews = (
  nodes: PullRequestNode["reviews"]["nodes"],
): SubmittedReview[] =>
  nodes.flatMap(({ author, commit, state, submittedAt }) =>
    author?.databaseId && submittedAt
      ? [
          {
            reviewer: {
              id: author.databaseId,
              login: toRestLogin(author),
              type: author.__typename,
            },
            state,
            submittedAt: new Date(submittedAt),
            commitId: commit?.oid ?? null,
          },
        ]
      : [],
  );

export interface ReviewFacts {
  authorId: number | undefined;
  /** last time it left draft or was reopened, its opening when it never did */
  readyAt: Date;
  /** oldest first */
  reviews: SubmittedReview[];
}

export interface ReadReviewFactsResult {
  /** by number; a pull request github does not have is absent */
  factsByNumber: Map<number, ReviewFacts>;
  rateLimit: RateLimitState;
}

export interface ReadReviewFactsOptions {
  octokit: GraphqlOctokit;
  repository: { _id: number; fullName: string };
  /** in one request, plus one for each 100 reviews more on a pull request */
  numbers: readonly number[];
}

/** What github knows of the reviews of pull requests, whatever webhook was missed. */
export const readReviewFacts = async ({
  octokit,
  repository,
  numbers,
}: ReadReviewFactsOptions): Promise<ReadReviewFactsResult> => {
  const factsByNumber = new Map<number, ReviewFacts>();
  let rateLimit: RateLimitState = { remaining: Number.NaN, limit: Number.NaN };
  let pages: PullRequestPage[] = numbers.map((number) => ({
    number,
    after: null,
  }));

  while (pages.length > 0) {
    const result = await queryReviewFacts(octokit, repository.fullName, pages);
    const answered = result.repository;
    if (answered?.databaseId !== repository._id) {
      throw new Error("this name is now another repository");
    }
    rateLimit = result.rateLimit;

    pages = pages.flatMap(({ number }): PullRequestPage[] => {
      const pullRequest = answered[`pr${number}`];
      if (!pullRequest) return [];
      const { author, createdAt, readyEvents, reviews } = pullRequest;
      const { hasNextPage, endCursor } = reviews.pageInfo;

      factsByNumber.set(number, {
        authorId: author?.databaseId ?? undefined,
        readyAt: new Date(readyEvents.nodes[0]?.createdAt ?? createdAt),
        reviews: [
          ...(factsByNumber.get(number)?.reviews ?? []),
          ...toSubmittedReviews(reviews.nodes),
        ],
      });
      return hasNextPage ? [{ number, after: endCursor }] : [];
    });
  }

  return { factsByNumber, rateLimit };
};
