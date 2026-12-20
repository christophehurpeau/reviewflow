import type {
  AccountOptionsChangedBy,
  AccountOptionsDocument,
  MongoStores,
} from "@reviewflow/core";
import type { AccountOptions } from "@reviewflow/modules";
import { serializeAccountOptionsFile } from "@reviewflow/modules";
import type { LabelsSyncsMongoStores } from "../labels-sync/enqueueLabelsSyncs.ts";
import { accountOptionsSchemaUrl } from "../webappUrl.ts";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import { accountOptionsStored } from "./accountOptionsStored.ts";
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

export interface DocumentWithActiveSync extends AccountOptionsDocument {
  repositorySync: ActiveRepositorySync;
}

export interface AccountOptionsWriteContext {
  mongoStores: LabelsSyncsMongoStores;
  octokit: AccountOptionsOctokit;
  accountId: number;
}

export const hasActiveSync = (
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
 * or write the options. It must not be archived either: it takes no commit.
 * When it no longer qualifies, the sync is disabled.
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
  const settled = (await mongoStores.accountOptions.partialUpdateByKey(
    accountId,
    {
      $set: {
        options: pending.options,
        changedBy: pending.changedBy,
        "repositorySync.blobSha": pending.blobSha,
        "repositorySync.commitSha": commitSha,
        "repositorySync.syncedAt": new Date(),
      },
      $unset: { "repositorySync.pending": true },
    },
  )) as DocumentWithActiveSync;
  await accountOptionsStored(mongoStores, accountId, document.options.labels);
  return settled;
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
 * reason, kept as `writeFailure` for the webapp: a write the push of an owner
 * triggers has no one to tell.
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
  const unsetOnStored: Record<string, true> = {
    "repositorySync.pending": true,
    "repositorySync.writeFailure": true,
    ...(clearDivergence ? { "repositorySync.divergence": true } : {}),
  };
  const content = serializeAccountOptionsFile(
    options,
    accountOptionsSchemaUrl(),
  );
  const blobSha = computeGitBlobSha(content);

  if (blobSha === expectedBlobSha) {
    await mongoStores.accountOptions.partialUpdateByKey(accountId, {
      $set: {
        options,
        changedBy,
        "repositorySync.blobSha": blobSha,
        "repositorySync.syncedAt": new Date(),
      },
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
      $set: {
        "repositorySync.writeFailure": {
          reason: result.reason,
          at: new Date(),
        },
      },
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
      "repositorySync.syncedAt": new Date(),
    },
    $unset: unsetOnStored,
  });
};

export const recordDivergence = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountId: number,
  divergence: { reason: string; commitSha?: string },
): Promise<void> => {
  await mongoStores.accountOptions.partialUpdateByKey(accountId, {
    $set: {
      "repositorySync.divergence": { ...divergence, at: new Date() },
    },
  });
};
