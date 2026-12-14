import type {
  AccountOptionsChangedBy,
  AccountOptionsDocument,
  AccountType,
  MongoStores,
} from "@reviewflow/core";
import type { AccountOptions } from "@reviewflow/modules";
import {
  defaultAccountOptions,
  serializeAccountOptionsFile,
} from "@reviewflow/modules";
import { reloadAccountOptions } from "../context/accountContext.ts";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import { withAccountOptionsLock } from "./accountOptionsLock.ts";
import { computeGitBlobSha } from "./gitBlobSha.ts";
import type {
  AccountOptionsOctokit,
  SyncRepositoryOnGithub,
} from "./syncRepositoryGithub.ts";
import {
  commitOptionsFile,
  readOptionsFileBlobSha,
  readOptionsFileCommitSha,
  readSyncRepository,
} from "./syncRepositoryGithub.ts";

type RepositorySync = NonNullable<AccountOptionsDocument["repositorySync"]>;

type ActiveRepositorySync = RepositorySync & { disabled?: undefined };

interface DocumentWithActiveSync extends AccountOptionsDocument {
  repositorySync: ActiveRepositorySync;
}

export interface AccountOptionsWriteContext {
  mongoStores: Pick<MongoStores, "accountOptions" | "repositories">;
  octokit: AccountOptionsOctokit;
  accountId: number;
}

const hasActiveSync = (
  document: AccountOptionsDocument,
): document is DocumentWithActiveSync =>
  document.repositorySync !== undefined && !document.repositorySync.disabled;

/** stops the sync until an owner enables it again; the file stays as it is */
export const disableRepositorySync = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountId: number,
  reason: string,
): Promise<void> => {
  await mongoStores.accountOptions.partialUpdateByKey(
    accountId,
    {
      $set: { "repositorySync.disabled": { reason, at: new Date() } },
      $unset: { "repositorySync.pending": true },
    },
    { repositorySync: { $exists: true } },
    { allowNotFound: true },
  );
};

/**
 * The sync repository must still belong to the account and be private: an
 * owner of another account, or anyone with a public one, would otherwise read
 * or write the options. When it no longer does, the sync is disabled.
 */
export const requireEligibleSyncRepository = async (
  { mongoStores, octokit, accountId }: AccountOptionsWriteContext,
  repositorySync: RepositorySync,
): Promise<SyncRepositoryOnGithub> => {
  const repository = await mongoStores.repositories.findByKey(
    repositorySync.repository.id,
  );
  const result =
    repository?.account.id === accountId
      ? await readSyncRepository(octokit, accountId, repository)
      : {
          eligible: false as const,
          reason: `${repositorySync.repository.name} is no longer a repository of the account`,
        };
  if (result.eligible) return result.repository;

  await disableRepositorySync(mongoStores, accountId, result.reason);
  throw new AccountOptionsWriteRefusalError(
    409,
    `The repository sync was disabled: ${result.reason}`,
  );
};

/**
 * A `pending` write left by a crash between the commit and storing it: when
 * the file holds its blob, the commit happened and the write is completed;
 * otherwise it never reached GitHub and is dropped.
 */
export const settlePendingWrite = async (
  { mongoStores, octokit, accountId }: AccountOptionsWriteContext,
  document: DocumentWithActiveSync,
  repository: SyncRepositoryOnGithub,
): Promise<DocumentWithActiveSync> => {
  const { pending } = document.repositorySync;
  if (!pending) return document;

  const fileBlobSha = await readOptionsFileBlobSha(octokit, repository);
  if (fileBlobSha !== pending.blobSha) {
    return (await mongoStores.accountOptions.partialUpdateByKey(accountId, {
      $unset: { "repositorySync.pending": true },
    })) as DocumentWithActiveSync;
  }

  const commitSha =
    (await readOptionsFileCommitSha(octokit, repository)) ??
    document.repositorySync.commitSha;
  return (await mongoStores.accountOptions.partialUpdateByKey(accountId, {
    $set: {
      options: pending.options,
      changedBy: pending.changedBy,
      "repositorySync.blobSha": pending.blobSha,
      "repositorySync.commitSha": commitSha,
    },
    $unset: { "repositorySync.pending": true },
  })) as DocumentWithActiveSync;
};

interface WriteOptionsToSyncRepositoryParams {
  repository: SyncRepositoryOnGithub;
  options: AccountOptions;
  changedBy: AccountOptionsChangedBy;
  /** the file's blob the commit applies to, `null`: the file does not exist */
  expectedBlobSha: string | null;
  clearDivergence?: boolean;
}

/**
 * Commits the options to the sync repository, then stores them. `pending` is
 * stored first, so that a crash between the commit and storing it is recovered
 * by `settlePendingWrite`. A commit GitHub refuses refuses the write with its
 * reason.
 */
export const writeOptionsToSyncRepository = async (
  { mongoStores, octokit, accountId }: AccountOptionsWriteContext,
  {
    repository,
    options,
    changedBy,
    expectedBlobSha,
    clearDivergence = false,
  }: WriteOptionsToSyncRepositoryParams,
): Promise<void> => {
  const unsetOnStored: Record<string, true> = clearDivergence
    ? { "repositorySync.pending": true, "repositorySync.divergence": true }
    : { "repositorySync.pending": true };
  const content = serializeAccountOptionsFile(options);
  const blobSha = computeGitBlobSha(content);

  if (blobSha === expectedBlobSha) {
    await mongoStores.accountOptions.partialUpdateByKey(accountId, {
      $set: { options, changedBy, "repositorySync.blobSha": blobSha },
      $unset: unsetOnStored,
    });
    return;
  }

  await mongoStores.accountOptions.partialUpdateByKey(accountId, {
    $set: { "repositorySync.pending": { blobSha, options, changedBy } },
  });

  const result = await commitOptionsFile(octokit, repository, {
    content,
    blobSha,
    expectedBlobSha,
  });

  if (!result.committed) {
    await mongoStores.accountOptions.partialUpdateByKey(accountId, {
      $unset: { "repositorySync.pending": true },
    });
    throw new AccountOptionsWriteRefusalError(
      409,
      `GitHub refused to commit ${repository.owner}/${repository.name}: ${result.reason}`,
    );
  }

  await mongoStores.accountOptions.partialUpdateByKey(accountId, {
    $set: {
      options,
      changedBy,
      "repositorySync.repository": { id: repository.id, name: repository.name },
      "repositorySync.blobSha": result.blobSha,
      "repositorySync.commitSha": result.commitSha,
    },
    $unset: unsetOnStored,
  });
};

const refuseDivergence = (document: DocumentWithActiveSync): void => {
  const { divergence } = document.repositorySync;
  if (!divergence) return;
  throw new AccountOptionsWriteRefusalError(
    409,
    `The repository's reviewflow.json diverged from the stored options (${divergence.reason}): push options an owner can apply, or overwrite the repository with the stored options`,
  );
};

export interface SaveAccountOptionsParams extends AccountOptionsWriteContext {
  accountType: AccountType;
  options: AccountOptions;
  changedBy: AccountOptionsChangedBy;
}

export const saveAccountOptions = (
  params: SaveAccountOptionsParams,
): Promise<void> =>
  withAccountOptionsLock(params.accountId, async () => {
    const { mongoStores, accountId, accountType, options, changedBy } = params;
    const document = await mongoStores.accountOptions.findByKey(accountId);

    if (!document) {
      await mongoStores.accountOptions.insertOne({
        _id: accountId,
        accountType,
        options,
        changedBy,
      });
    } else if (hasActiveSync(document)) {
      const repository = await requireEligibleSyncRepository(
        params,
        document.repositorySync,
      );
      refuseDivergence(document);
      const settled = await settlePendingWrite(params, document, repository);
      await writeOptionsToSyncRepository(params, {
        repository,
        options,
        changedBy,
        expectedBlobSha: settled.repositorySync.blobSha,
      });
    } else {
      await mongoStores.accountOptions.partialUpdateByKey(accountId, {
        $set: { options, changedBy },
      });
    }

    await reloadAccountOptions(accountId);
  });

export interface EnableRepositorySyncParams extends AccountOptionsWriteContext {
  accountType: AccountType;
  repositoryId: number;
  changedBy: AccountOptionsChangedBy;
}

/**
 * Writes the stored options to `reviewflow.json` of the repository, replacing
 * the file if there is one (git history keeps it), then syncs with it. A
 * protected default branch refuses it at once. No `pending` is stored: the
 * sync starts only once committed, and enabling again overwrites the file.
 */
export const enableRepositorySync = (
  params: EnableRepositorySyncParams,
): Promise<void> =>
  withAccountOptionsLock(params.accountId, async () => {
    const {
      mongoStores,
      octokit,
      accountId,
      accountType,
      repositoryId,
      changedBy,
    } = params;
    const storedRepository =
      await mongoStores.repositories.findByKey(repositoryId);
    if (storedRepository?.account.id !== accountId) {
      throw new AccountOptionsWriteRefusalError(
        404,
        "Unknown repository for this account",
      );
    }

    const result = await readSyncRepository(
      octokit,
      accountId,
      storedRepository,
    );
    if (!result.eligible) {
      throw new AccountOptionsWriteRefusalError(
        400,
        `Cannot sync the options with this repository: ${result.reason}`,
      );
    }
    const { repository } = result;

    const document =
      (await mongoStores.accountOptions.findByKey(accountId)) ??
      (await mongoStores.accountOptions.insertOne({
        _id: accountId,
        accountType,
        options: structuredClone(defaultAccountOptions),
        changedBy,
      }));

    const content = serializeAccountOptionsFile(document.options);
    const blobSha = computeGitBlobSha(content);
    const fileBlobSha = await readOptionsFileBlobSha(octokit, repository);

    const commit = await (async () => {
      if (fileBlobSha === blobSha) {
        const commitSha = await readOptionsFileCommitSha(octokit, repository);
        return {
          committed: true as const,
          blobSha,
          commitSha: commitSha ?? "",
        };
      }
      return commitOptionsFile(octokit, repository, {
        content,
        blobSha,
        expectedBlobSha: fileBlobSha,
      });
    })();
    if (!commit.committed) {
      throw new AccountOptionsWriteRefusalError(
        409,
        `GitHub refused to commit ${repository.owner}/${repository.name}: ${commit.reason}`,
      );
    }

    await mongoStores.accountOptions.partialUpdateByKey(accountId, {
      $set: {
        repositorySync: {
          repository: { id: repository.id, name: repository.name },
          blobSha: commit.blobSha,
          commitSha: commit.commitSha,
        },
      },
    });
    await reloadAccountOptions(accountId);
  });

/** stops the sync; the file stays in the repository */
export const removeRepositorySync = (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountId: number,
): Promise<void> =>
  withAccountOptionsLock(accountId, async () => {
    await mongoStores.accountOptions.partialUpdateByKey(
      accountId,
      { $unset: { repositorySync: true } },
      undefined,
      { allowNotFound: true },
    );
  });

/**
 * Writes the stored options over whatever `reviewflow.json` holds at the head
 * of the default branch, then clears the divergence.
 */
export const overwriteSyncRepository = (
  params: AccountOptionsWriteContext,
): Promise<void> =>
  withAccountOptionsLock(params.accountId, async () => {
    const { mongoStores, octokit, accountId } = params;
    const document = await mongoStores.accountOptions.findByKey(accountId);
    if (!document?.repositorySync) {
      throw new AccountOptionsWriteRefusalError(
        409,
        "The options are not synced with a repository",
      );
    }
    if (!hasActiveSync(document)) {
      throw new AccountOptionsWriteRefusalError(
        409,
        `The repository sync is disabled (${document.repositorySync.disabled?.reason}): enable it again`,
      );
    }

    const repository = await requireEligibleSyncRepository(
      params,
      document.repositorySync,
    );
    const settled = await settlePendingWrite(params, document, repository);
    const fileBlobSha = await readOptionsFileBlobSha(octokit, repository);

    await writeOptionsToSyncRepository(params, {
      repository,
      options: settled.options,
      changedBy: settled.changedBy,
      expectedBlobSha: fileBlobSha,
      clearDivergence: true,
    });
    await reloadAccountOptions(accountId);
  });
