import { ACCOUNT_OPTIONS_FILE_PATH } from "@reviewflow/modules";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import { withAccountOptionsLock } from "./accountOptionsLock.ts";
import type {
  AccountOptionsOctokit,
  SyncRepositoryOnGithub,
} from "./syncRepositoryGithub.ts";
import {
  readOptionsFileBlobSha,
  readOptionsFileCommitSha,
} from "./syncRepositoryGithub.ts";
import type {
  AccountOptionsWriteContext,
  DocumentWithActiveSync,
} from "./syncRepositoryState.ts";
import {
  hasActiveSync,
  recordDivergence,
  requireEligibleSyncRepository,
  settlePendingWrite,
} from "./syncRepositoryState.ts";

const MISSED_CHANGE_REASON = `${ACCOUNT_OPTIONS_FILE_PATH} changed in the repository without reviewflow applying it`;

/** `undefined`: no longer eligible, the sync is now disabled */
const readEligibleRepository = async (
  context: AccountOptionsWriteContext,
  document: DocumentWithActiveSync,
): Promise<SyncRepositoryOnGithub | undefined> => {
  try {
    return await requireEligibleSyncRepository(
      context,
      document.repositorySync,
    );
  } catch (error) {
    if (error instanceof AccountOptionsWriteRefusalError) return undefined;
    throw error;
  }
};

/** a path that is not a file holds no blob the stored one can match */
const readFileBlobShaOrNull = async (
  octokit: AccountOptionsOctokit,
  repository: SyncRepositoryOnGithub,
): Promise<string | null> => {
  try {
    return await readOptionsFileBlobSha(octokit, repository);
  } catch (error) {
    if (error instanceof AccountOptionsWriteRefusalError) return null;
    throw error;
  }
};

interface CheckSyncRepositoryFileOptions {
  /** checks nothing when the account syncs with another repository */
  onlyRepositoryId?: number;
}

/**
 * Run when the file may have changed without a push applying it: a push missed meanwhile cannot be applied, its
 * pusher being unknown (a commit's git author can be forged), so a file that
 * no longer holds the stored blob records a divergence instead. A recorded
 * divergence is kept as it is.
 */
export const checkSyncRepositoryFile = async (
  context: AccountOptionsWriteContext,
  { onlyRepositoryId }: CheckSyncRepositoryFileOptions = {},
): Promise<void> => {
  const { mongoStores, octokit, accountId } = context;
  const stored = await mongoStores.accountOptions.findByKey(accountId);
  if (!stored || !hasActiveSync(stored)) return;
  if (
    onlyRepositoryId !== undefined &&
    stored.repositorySync.repository.id !== onlyRepositoryId
  ) {
    return;
  }

  await withAccountOptionsLock(accountId, async () => {
    const document = await mongoStores.accountOptions.findByKey(accountId);
    if (!document || !hasActiveSync(document)) return;
    if (document.repositorySync.divergence) return;

    const repository = await readEligibleRepository(context, document);
    if (!repository) return;

    const fileBlobSha = await readFileBlobShaOrNull(octokit, repository);
    const { blobSha, pending } = document.repositorySync;
    if (fileBlobSha === pending?.blobSha) {
      await settlePendingWrite(context, document, repository);
      return;
    }
    if (fileBlobSha === blobSha) return;

    const commitSha = await readOptionsFileCommitSha(octokit, repository);
    await recordDivergence(mongoStores, accountId, {
      reason: MISSED_CHANGE_REASON,
      ...(commitSha ? { commitSha } : {}),
    });
  });
};
