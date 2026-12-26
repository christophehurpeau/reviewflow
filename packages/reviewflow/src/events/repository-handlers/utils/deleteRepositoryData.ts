import type { MongoStores } from "@reviewflow/core";
import { deleteRepoContext } from "../../../context/repoContext.ts";

export interface DeleteRepositoryDataOptions {
  mongoStores: MongoStores;
  repositoryId: number;
}

/**
 * Drops everything mirrored for a repository reviewflow no longer sees: deleted
 * on github, or removed from the installation. Nothing else can reach these
 * documents, since every webhook for that repository stopped as well.
 *
 * Resolves whether it had open pull requests, which the slack homes still show.
 */
export const deleteRepositoryData = async ({
  mongoStores,
  repositoryId,
}: DeleteRepositoryDataOptions): Promise<{ hadOpenPrs: boolean }> => {
  await Promise.all([
    mongoStores.repositoryImports.deleteMany({ _id: repositoryId }),
    mongoStores.labelsSyncs.deleteMany({ _id: repositoryId }),
  ]);
  // first: it awaits an in-flight context init, which would otherwise insert the
  // repository document back after the delete below
  await deleteRepoContext(repositoryId);

  const openPrsCount = await mongoStores.prs.count({
    "repo.id": repositoryId,
    isClosed: false,
  });

  await Promise.all([
    mongoStores.prs.deleteMany({ "repo.id": repositoryId }),
    mongoStores.labels.deleteMany({ "repo.id": repositoryId }),
    mongoStores.notifications.deleteMany({ "repo.id": repositoryId }),
  ]);
  // deleteMany, not deleteByKey: the subscribe store's deleteByKey reads the
  // document before deleting it and throws when it is already missing, which
  // happens when github delivers both repository.deleted and
  // installation_repositories.removed, or when reviewflow never stored it
  await mongoStores.repositories.deleteMany({ _id: repositoryId });

  return { hadOpenPrs: openPrsCount > 0 };
};
