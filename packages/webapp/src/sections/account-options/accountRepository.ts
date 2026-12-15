import type { RepositoryRef, RepositorySummary } from "@reviewflow/modules";

/**
 * An archived repository takes no pull request nor commit, so the server
 * refuses it in the options: it is never offered, and one already stored is
 * flagged so that it can be removed.
 */
export interface AccountRepository extends RepositoryRef {
  archived: boolean;
}

export const archivedFlag = "archived";

export const toAccountRepositories = (
  repositories: RepositorySummary[],
): AccountRepository[] =>
  repositories.map(({ _id, name, archived }) => ({ id: _id, name, archived }));

export const toPickableRepositories = (
  repositories: AccountRepository[],
): RepositoryRef[] =>
  repositories
    .filter(({ archived }) => !archived)
    .map(({ id, name }) => ({ id, name }));

export const archivedRepositoryIdsOf = (
  repositories: AccountRepository[],
): ReadonlySet<number> =>
  new Set(repositories.filter(({ archived }) => archived).map(({ id }) => id));
