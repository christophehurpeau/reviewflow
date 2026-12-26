import type { AuthenticatedWsUser } from "../resources/getAuthenticatedUser.ts";
import type { GithubRefusalMessages } from "./githubAsUser.ts";
import {
  createApi,
  isGithubError,
  toResourcesServerError,
} from "./githubAsUser.ts";

const cacheMs = 10 * 60 * 1000;
const maxCachedAnswers = 20_000;
const repositoriesPerRequest = 100;

const refusalMessages: GithubRefusalMessages = {
  refused: "Github refused to say which repositories you can read",
  notAccepted: "Github could not say which repositories you can read",
  failed: "Could not check on github which repositories you can read",
};

export interface CheckedRepository {
  id: number;
  owner: string;
  name: string;
}

type ReadabilityAnswer = Record<string, { databaseId: number } | null>;

type AskGithub = (
  accessToken: string,
  query: string,
) => Promise<ReadabilityAnswer>;

/**
 * A repository the user cannot see makes the whole request an error, which
 * still carries the answer for the others.
 */
const getPartialAnswer = (error: unknown): ReadabilityAnswer | undefined => {
  if (!(error instanceof Error) || error.name !== "GraphqlResponseError") {
    return undefined;
  }
  return (error as { data?: ReadabilityAnswer | null }).data ?? undefined;
};

/**
 * The octokit error carries the user's token in `request.headers.authorization`,
 * so it is never rethrown nor logged as is.
 */
const askGithubAsUser: AskGithub = async (accessToken, query) => {
  try {
    return await createApi(accessToken).graphql<ReadabilityAnswer>(query);
  } catch (error) {
    const answer = getPartialAnswer(error);
    if (answer) return answer;
    throw toResourcesServerError(
      isGithubError(error) ? error : { status: 500 },
      refusalMessages,
    );
  }
};

const buildQuery = (repositories: readonly CheckedRepository[]): string =>
  `query readableRepositories {\n${repositories
    .map(
      ({ id, owner, name }) =>
        `  r${id}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) { databaseId }`,
    )
    .join("\n")}\n}`;

export type ReadReadableRepositoryIds = (
  user: Pick<AuthenticatedWsUser, "accessToken" | "id">,
  repositories: readonly CheckedRepository[],
) => Promise<ReadonlySet<number>>;

interface CachedAnswer {
  isReadable: boolean;
  expiresAt: number;
}

export interface ReadableRepositoriesOptions {
  askGithub?: AskGithub;
  now?: () => number;
}

/**
 * Which repositories the user can read, from GitHub with their own token:
 * reviewflow does not store it. An answer is kept 10 minutes. A name that now
 * belongs to another repository is not readable.
 */
export const createReadableRepositories = ({
  askGithub = askGithubAsUser,
  now = Date.now,
}: ReadableRepositoriesOptions = {}): ReadReadableRepositoryIds => {
  const answers = new Map<string, CachedAnswer>();
  const keyOf = (userId: number, repositoryId: number): string =>
    `${userId}/${repositoryId}`;

  const remember = (key: string, isReadable: boolean): void => {
    if (answers.size >= maxCachedAnswers) answers.clear();
    answers.set(key, { isReadable, expiresAt: now() + cacheMs });
  };

  return async (user, repositories) => {
    const byId = new Map(
      repositories.map((repository) => [repository.id, repository]),
    );
    const readableIds = new Set<number>();
    const unknown: CheckedRepository[] = [];
    for (const repository of byId.values()) {
      const answer = answers.get(keyOf(user.id, repository.id));
      if (!answer || answer.expiresAt <= now()) unknown.push(repository);
      else if (answer.isReadable) readableIds.add(repository.id);
    }

    for (
      let start = 0;
      start < unknown.length;
      start += repositoriesPerRequest
    ) {
      const batch = unknown.slice(start, start + repositoriesPerRequest);
      const answer = await askGithub(user.accessToken, buildQuery(batch));
      for (const { id } of batch) {
        const isReadable = answer[`r${id}`]?.databaseId === id;
        remember(keyOf(user.id, id), isReadable);
        if (isReadable) readableIds.add(id);
      }
    }
    return readableIds;
  };
};
