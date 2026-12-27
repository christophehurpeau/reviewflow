import type {
  AccountOptionsChangedBy,
  AccountType,
  MongoStores,
} from "@reviewflow/core";
import type { AccountOptions } from "@reviewflow/modules";
import {
  defaultAccountOptions,
  renderSyncRepositoryReadme,
  serializeAccountOptionsFile,
} from "@reviewflow/modules";
import { Logger } from "nightingale-logger";
import { reloadAccountOptions } from "../context/accountContexts.ts";
import { accountOptionsSchemaUrl, accountOptionsUrl } from "../webappUrl.ts";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import { withAccountOptionsLock } from "./accountOptionsLock.ts";
import { accountOptionsStored } from "./accountOptionsStored.ts";
import { computeGitBlobSha } from "./gitBlobSha.ts";
import {
  commitOptionsFile,
  commitSyncRepositoryReadme,
  readDefaultBranchCommitRefusal,
  readGithubErrorReason,
  readOptionsFileBlobSha,
  readOptionsFileCommitSha,
  readSyncRepository,
} from "./syncRepositoryGithub.ts";
import type {
  AccountOptionsWriteContext,
  DocumentWithActiveSync,
} from "./syncRepositoryState.ts";
import {
  hasActiveSync,
  requireEligibleSyncRepository,
  settlePendingWrite,
  writeOptionsToSyncRepository,
} from "./syncRepositoryState.ts";

const logger = new Logger("reviewflow:writeAccountOptions");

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
  /** the `changedBy.at` the options were edited from, `null`: none were stored */
  basedOn: number | null;
  changedBy: AccountOptionsChangedBy;
}

export const saveAccountOptions = (
  params: SaveAccountOptionsParams,
): Promise<void> =>
  withAccountOptionsLock(params.accountId, async () => {
    const { mongoStores, accountId, accountType, options, changedBy } = params;
    const document = await mongoStores.accountOptions.findByKey(accountId);

    // every option is written: those someone else changed meanwhile would be
    // restored without a word
    if (params.basedOn !== (document?.changedBy.at.getTime() ?? null)) {
      throw new AccountOptionsWriteRefusalError(
        409,
        "The options were changed since you opened them: close this form and open it again to start from the current ones",
      );
    }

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

    await accountOptionsStored(
      mongoStores,
      accountId,
      document?.options.labels ?? defaultAccountOptions.labels,
    );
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
 * A ruleset refusing the bot's commits to the default branch refuses it too:
 * the first commit of an empty repository creates the branch, which such a
 * ruleset lets through, then refuses every save after it.
 * A readme linking the documentation of the options follows, unless there is
 * one already: the sync works without it, so failing to commit it is kept as
 * `readmeFailure` for the webapp.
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
    const commitRefusal = await readDefaultBranchCommitRefusal(
      octokit,
      repository,
    );
    if (commitRefusal) {
      throw new AccountOptionsWriteRefusalError(
        400,
        `Cannot sync the options with this repository: ${commitRefusal}`,
      );
    }

    const document =
      (await mongoStores.accountOptions.findByKey(accountId)) ??
      (await mongoStores.accountOptions.insertOne({
        _id: accountId,
        accountType,
        options: structuredClone(defaultAccountOptions),
        changedBy,
      }));

    const content = serializeAccountOptionsFile(
      document.options,
      accountOptionsSchemaUrl(),
    );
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
          syncedAt: new Date(),
        },
      },
    });
    await reloadAccountOptions(accountId);

    await commitSyncRepositoryReadme(
      octokit,
      repository,
      renderSyncRepositoryReadme({
        accountLogin: repository.owner,
        optionsUrl: accountOptionsUrl(accountType, repository.owner),
      }),
    ).catch(async (error: unknown) => {
      logger.warn("could not commit the readme of the sync repository", {
        accountId,
        repositoryId: repository.id,
        error,
      });
      await mongoStores.accountOptions.partialUpdateByKey(accountId, {
        $set: {
          "repositorySync.readmeFailure": {
            reason: readGithubErrorReason(error),
            at: new Date(),
          },
        },
      });
    });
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
    await accountOptionsStored(mongoStores, accountId, document.options.labels);
  });
