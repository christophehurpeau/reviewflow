import type { MongoStores } from "@reviewflow/core";
import { NotFoundError } from "liwi-store";
import { deleteRepoContext } from "../../../context/repoContext.ts";

export interface SetRepositoryArchivedOptions {
  mongoStores: MongoStores;
  repositoryId: number;
  archived: boolean;
}

/**
 * An archive is reversible on github, so the repository, its settings and its
 * labels are kept and only flagged. Its open pull requests are dropped: they
 * can no longer change, and reviewflow would keep showing them as open work.
 * The closed ones are kept, so that archiving does not lower past stats, and
 * age out with the retention.
 */
export const setRepositoryArchived = async ({
  mongoStores,
  repositoryId,
  archived,
}: SetRepositoryArchivedOptions): Promise<void> => {
  // first: it awaits an in-flight context init, which would otherwise insert
  // documents back after the update below
  await deleteRepoContext(repositoryId);

  // the event can concern a repository the bot never stored: nothing to flag,
  // and its open pull requests are still dropped below
  try {
    await mongoStores.repositories.partialUpdateByKey(repositoryId, {
      $set: { archived },
    });
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
  }

  if (archived) {
    await Promise.all([
      mongoStores.prs.deleteMany({ "repo.id": repositoryId, isClosed: false }),
      mongoStores.notifications.deleteMany({ "repo.id": repositoryId }),
    ]);
  }
};
