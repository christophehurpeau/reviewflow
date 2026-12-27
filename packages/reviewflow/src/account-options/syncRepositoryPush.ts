import { arePublicHolidaysKnown } from "@reviewflow/core";
import type {
  AccountOptionsChangedBy,
  AccountOptionsDocument,
  MongoStores,
} from "@reviewflow/core";
import type {
  AccountOptions,
  AccountOptionsFile,
  AccountOptionsKnownRefs,
  RepositoryRef,
  UserRef,
} from "@reviewflow/modules";
import {
  ACCOUNT_OPTIONS_FILE_PATH,
  parseAccountOptionsFile,
  resolveAccountOptionsFile,
  userRefsInFile,
} from "@reviewflow/modules";
import type { LabelsSyncsMongoStores } from "../labels-sync/enqueueLabelsSyncs.ts";
import { readOrgMemberRole } from "../utils/github/readOrgMemberRole.ts";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import { withAccountOptionsLock } from "./accountOptionsLock.ts";
import { accountOptionsStored } from "./accountOptionsStored.ts";
import type { SyncRepositoryOnGithub } from "./syncRepositoryGithub.ts";
import {
  isNotFound,
  readGithubAccountById,
  readOptionsFileBlobSha,
} from "./syncRepositoryGithub.ts";
import type {
  OptionsFileAtCommit,
  OptionsFileTouch,
  SyncRepositoryPushOctokit,
} from "./syncRepositoryPushGithub.ts";
import {
  isOptionsFileChangedSince,
  readAutoMergedPullRequestNumber,
  readDefaultBranchHeadSha,
  readOptionsFileAtCommit,
  readOptionsFileTouch,
} from "./syncRepositoryPushGithub.ts";
import type {
  AccountOptionsWriteContext,
  DocumentWithActiveSync,
} from "./syncRepositoryState.ts";
import {
  disableRepositorySync,
  hasActiveSync,
  recordDivergence,
  settlePendingWrite,
  writeOptionsToSyncRepository,
} from "./syncRepositoryState.ts";

type SyncRepositoryStores = LabelsSyncsMongoStores &
  Pick<MongoStores, "orgTeams">;

export interface PushSender {
  id: number;
  login: string;
  type?: string;
}

/** the fields of a `push` payload the sync reads */
export interface SyncRepositoryPushEvent {
  ref: string;
  before: string;
  after: string;
  forced: boolean;
  repository: {
    id: number;
    name: string;
    full_name: string;
    private: boolean;
    default_branch: string;
    owner: { id: number; login: string };
  };
  sender: PushSender | undefined;
  /** who pushed: a login, or a deploy key while `sender` is who added it */
  pusher: { name: string };
}

export interface PushLogger {
  warn: (details: Record<string, unknown>, message: string) => void;
}

interface SyncRepositoryPushContext {
  mongoStores: SyncRepositoryStores;
  octokit: SyncRepositoryPushOctokit;
  push: SyncRepositoryPushEvent;
  log: PushLogger;
}

interface AccountPushContext extends SyncRepositoryPushContext {
  writeContext: AccountOptionsWriteContext;
  document: DocumentWithActiveSync;
  repository: SyncRepositoryOnGithub;
}

const findActiveSyncDocuments = (
  mongoStores: Pick<MongoStores, "accountOptions">,
  repositoryId: number,
): Promise<AccountOptionsDocument[]> =>
  mongoStores.accountOptions.findAll({
    "repositorySync.repository.id": repositoryId,
    "repositorySync.disabled": { $exists: false },
  });

const findActiveSyncDocument = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountId: number,
  repositoryId: number,
): Promise<DocumentWithActiveSync | undefined> => {
  const document = await mongoStores.accountOptions.findByKey(accountId);
  if (!document || !hasActiveSync(document)) return undefined;
  return document.repositorySync.repository.id === repositoryId
    ? document
    : undefined;
};

/**
 * Disables, under each account's lock, the active syncs with this repository
 * of every account but `keptAccountId`.
 */
export const disableSyncsWithRepository = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  {
    repositoryId,
    reason,
    keptAccountId,
  }: { repositoryId: number; reason: string; keptAccountId?: number },
): Promise<void> => {
  const documents = await findActiveSyncDocuments(mongoStores, repositoryId);
  for (const { _id: accountId } of documents) {
    if (accountId === keptAccountId) continue;
    await withAccountOptionsLock(accountId, async () => {
      if (await findActiveSyncDocument(mongoStores, accountId, repositoryId)) {
        await disableRepositorySync(mongoStores, accountId, reason);
      }
    });
  }
};

/**
 * Read from the payload, not from the stored repository: the push may be the
 * first news of a transfer or of a repository made public.
 */
const readEligibilityRefusal = ({
  push: { repository },
  document,
}: Pick<AccountPushContext, "push" | "document">): string | undefined => {
  if (repository.owner.id !== document._id) {
    return `${repository.full_name} no longer belongs to the account`;
  }
  if (!repository.private) return `${repository.full_name} is public`;
  return undefined;
};

const isAccountOwner = async (
  { octokit, document, push }: AccountPushContext,
  sender: PushSender,
): Promise<boolean> => {
  if (document.accountType === "User") return sender.id === document._id;
  const role = await readOrgMemberRole(octokit, {
    orgLogin: push.repository.owner.login,
    userId: sender.id,
    userLogin: sender.login,
  });
  return role === "admin";
};

const isPushedBySender = (
  { pusher }: SyncRepositoryPushEvent,
  sender: PushSender,
): boolean => pusher.name.toLowerCase() === sender.login.toLowerCase();

interface AuthorshipParams {
  sender: PushSender;
  file: OptionsFileAtCommit;
  touch: Exclude<OptionsFileTouch, "untouched">;
}

/** why the push does not show that an owner made this change of the file */
const readAuthorshipRefusal = async (
  context: AccountPushContext,
  { sender, file, touch }: AuthorshipParams,
): Promise<string | undefined> => {
  const { octokit, push, repository } = context;
  if (!isPushedBySender(push, sender)) {
    return `${ACCOUNT_OPTIONS_FILE_PATH} was pushed by ${push.pusher.name}, not by ${sender.login}`;
  }
  if (
    touch === "undetermined" &&
    !(await isOptionsFileChangedSince(octokit, repository, {
      before: push.before,
      file,
    }))
  ) {
    return `${ACCOUNT_OPTIONS_FILE_PATH} may have been changed before the push of ${sender.login}`;
  }
  const autoMergedNumber = await readAutoMergedPullRequestNumber(
    octokit,
    repository,
    push.after,
  );
  return autoMergedNumber === undefined
    ? undefined
    : `${ACCOUNT_OPTIONS_FILE_PATH} was changed by #${autoMergedNumber}, merged by auto-merge`;
};

const lookUpLogin = async (
  octokit: SyncRepositoryPushOctokit,
  login: string,
): Promise<UserRef | undefined> => {
  try {
    const { data } = await octokit.rest.users.getByUsername({
      username: login,
    });
    return { id: Number(data.id), login: data.login };
  } catch (error) {
    if (isNotFound(error)) return undefined;
    throw error;
  }
};

const readRepositoryName = (fullName: string): string =>
  fullName.slice(fullName.indexOf("/") + 1);

interface AccountRefs {
  known: AccountOptionsKnownRefs;
  archivedRepositoryIds: ReadonlySet<number>;
}

const readGithubAccounts = (
  octokit: SyncRepositoryPushOctokit,
  file: AccountOptionsFile,
): Promise<(UserRef | undefined)[]> => {
  const ids = new Set<number>();
  const loginsWithoutId = new Set<string>();
  for (const { id, login } of userRefsInFile(file)) {
    if (id === undefined) loginsWithoutId.add(login);
    else ids.add(id);
  }
  return Promise.all([
    ...[...ids].map((id) => readGithubAccountById(octokit, id)),
    ...[...loginsWithoutId].map((login) => lookUpLogin(octokit, login)),
  ]);
};

/** an id or a login GitHub does not know is left out: resolving it then fails */
const readAccountRefs = async (
  { mongoStores, octokit, document }: AccountPushContext,
  file: AccountOptionsFile,
): Promise<AccountRefs> => {
  const [repositories, teams, users] = await Promise.all([
    mongoStores.repositories.findAll({ "account.id": document._id }),
    document.accountType === "Organization"
      ? mongoStores.orgTeams.findAll({ "org.id": document._id })
      : Promise.resolve([]),
    readGithubAccounts(octokit, file),
  ]);
  return {
    known: {
      repositories: repositories.map(({ _id, fullName }) => ({
        id: _id,
        name: readRepositoryName(fullName),
      })),
      teams: teams.map(({ _id, name }) => ({ id: _id, name })),
      users: users.filter((user) => user !== undefined),
    },
    archivedRepositoryIds: new Set(
      repositories.filter(({ archived }) => archived).map(({ _id }) => _id),
    ),
  };
};

const repositoryRefsOf = (options: AccountOptions): RepositoryRef[] => [
  ...(Array.isArray(options.lintPullRequestTitleWithConventionalCommit)
    ? options.lintPullRequestTitleWithConventionalCommit
    : []),
  ...(options.approveOnLabel ?? []).flatMap(({ repositories }) => repositories),
];

/** an archived repository takes no pull request: the options cannot name one */
const readArchivedRepositoriesRefusal = (
  options: AccountOptions,
  archivedRepositoryIds: ReadonlySet<number>,
): string | undefined => {
  const names = [
    ...new Set(
      repositoryRefsOf(options)
        .filter(({ id }) => archivedRepositoryIds.has(id))
        .map(({ name }) => `\`${name}\``),
    ),
  ];
  if (names.length === 0) return undefined;
  return names.length === 1
    ? `repository ${names[0]} is archived`
    : `repositories ${names.join(", ")} are archived`;
};

const readPublicHolidaysRefusal = ({
  publicHolidays,
}: AccountOptions): string | undefined =>
  publicHolidays === undefined || arePublicHolidaysKnown(publicHolidays)
    ? undefined
    : `no country or region has the code \`${publicHolidays}\``;

const isFileStored = (
  { repositorySync }: DocumentWithActiveSync,
  file: OptionsFileAtCommit,
): boolean =>
  file.status === "file" &&
  (file.blobSha === repositorySync.blobSha ||
    file.blobSha === repositorySync.pending?.blobSha);

/**
 * A later push may have applied the file at head already: the stored options
 * then match it, and this one is only stale.
 */
const isHeadFileStored = async ({
  octokit,
  repository,
  document,
}: AccountPushContext): Promise<boolean> => {
  try {
    const headBlobSha = await readOptionsFileBlobSha(octokit, repository);
    return headBlobSha === document.repositorySync.blobSha;
  } catch (error) {
    if (error instanceof AccountOptionsWriteRefusalError) return false;
    throw error;
  }
};

type ReadPushedOptionsResult =
  | {
      applicable: true;
      options: AccountOptionsDocument["options"];
      hasResolvedNames: boolean;
      blobSha: string;
    }
  | { applicable: false; reason: string };

const readPushedOptions = async (
  context: AccountPushContext,
  file: OptionsFileAtCommit,
): Promise<ReadPushedOptionsResult> => {
  if (file.status === "missing") {
    return {
      applicable: false,
      reason: `${ACCOUNT_OPTIONS_FILE_PATH} was removed`,
    };
  }
  if (file.status === "not-a-file" || file.content === undefined) {
    return {
      applicable: false,
      reason: `${ACCOUNT_OPTIONS_FILE_PATH} is not a file reviewflow can read`,
    };
  }
  const parsed = parseAccountOptionsFile(file.content);
  if (!parsed.valid) {
    return {
      applicable: false,
      reason: `${ACCOUNT_OPTIONS_FILE_PATH} is invalid: ${parsed.reason}`,
    };
  }
  const { known, archivedRepositoryIds } = await readAccountRefs(
    context,
    parsed.file,
  );
  const resolved = resolveAccountOptionsFile(
    parsed.file,
    known,
    context.document.options.labels,
  );
  if (!resolved.resolved) {
    return {
      applicable: false,
      reason: `${ACCOUNT_OPTIONS_FILE_PATH} is invalid: ${resolved.reason}`,
    };
  }
  const refusal =
    readArchivedRepositoriesRefusal(resolved.options, archivedRepositoryIds) ??
    readPublicHolidaysRefusal(resolved.options);
  if (refusal) {
    return {
      applicable: false,
      reason: `${ACCOUNT_OPTIONS_FILE_PATH} is invalid: ${refusal}`,
    };
  }
  return {
    applicable: true,
    options: resolved.options,
    hasResolvedNames: resolved.hasResolvedNames,
    blobSha: file.blobSha,
  };
};

const writeResolvedIdsBack = async (
  context: AccountPushContext,
  params: {
    options: AccountOptionsDocument["options"];
    changedBy: AccountOptionsChangedBy;
    blobSha: string;
  },
): Promise<void> => {
  try {
    await writeOptionsToSyncRepository(context.writeContext, {
      repository: context.repository,
      options: params.options,
      changedBy: params.changedBy,
      expectedBlobSha: params.blobSha,
    });
  } catch (error) {
    if (!(error instanceof AccountOptionsWriteRefusalError)) throw error;
    // the options are applied: only ids are missing from the file, or logins
    // stale, and the next write of the options fixes them
    context.log.warn(
      { accountId: context.document._id, reason: error.message },
      "could not write the resolved ids and logins back to reviewflow.json",
    );
  }
};

const applyPushToAccount = async (
  context: AccountPushContext,
): Promise<void> => {
  const { mongoStores, octokit, push, document, repository, writeContext } =
    context;
  const accountId = document._id;
  const divergeAt = (reason: string): Promise<void> =>
    recordDivergence(mongoStores, accountId, {
      reason,
      commitSha: push.after,
    });

  const touch = await readOptionsFileTouch(octokit, repository, push);
  if (touch === "untouched") return;

  const file = await readOptionsFileAtCommit(octokit, repository, push.after);
  if (isFileStored(document, file)) {
    await settlePendingWrite(writeContext, document, repository);
    return;
  }

  const headSha = await readDefaultBranchHeadSha(octokit, repository);
  if (headSha !== push.after) {
    if (await isHeadFileStored(context)) return;
    await divergeAt(
      `${push.after} is no longer the head of ${repository.defaultBranch}: its push was received after a later one`,
    );
    return;
  }

  const { sender } = push;
  if (!sender || !(await isAccountOwner(context, sender))) {
    await divergeAt(
      `${sender?.login ?? "an unknown account"} pushed ${ACCOUNT_OPTIONS_FILE_PATH} without being an owner of ${push.repository.owner.login}`,
    );
    return;
  }

  const authorshipRefusal = await readAuthorshipRefusal(context, {
    sender,
    file,
    touch,
  });
  if (authorshipRefusal) {
    await divergeAt(authorshipRefusal);
    return;
  }

  const pushed = await readPushedOptions(context, file);
  if (!pushed.applicable) {
    await divergeAt(pushed.reason);
    return;
  }

  const changedBy: AccountOptionsChangedBy = {
    id: sender.id,
    login: sender.login,
    at: new Date(),
    via: "repository",
  };
  await mongoStores.accountOptions.partialUpdateByKey(accountId, {
    $set: {
      options: pushed.options,
      changedBy,
      "repositorySync.blobSha": pushed.blobSha,
      "repositorySync.commitSha": push.after,
      "repositorySync.syncedAt": new Date(),
    },
    $unset: {
      "repositorySync.pending": true,
      "repositorySync.divergence": true,
    },
  });
  await accountOptionsStored(mongoStores, accountId, document.options.labels);

  if (pushed.hasResolvedNames) {
    await writeResolvedIdsBack(context, {
      options: pushed.options,
      changedBy,
      blobSha: pushed.blobSha,
    });
  }
};

/**
 * A push to the default branch of a sync repository applies its
 * `reviewflow.json` to the options of the account the sync belongs to, when
 * one of its owners pushed that change. Anything else that changes the file records a
 * divergence and keeps the stored options.
 */
export const handleSyncRepositoryPush = async (
  context: SyncRepositoryPushContext,
): Promise<void> => {
  const { mongoStores, octokit, push } = context;
  if (push.ref !== `refs/heads/${push.repository.default_branch}`) return;

  const documents = await findActiveSyncDocuments(
    mongoStores,
    push.repository.id,
  );
  for (const { _id: accountId } of documents) {
    await withAccountOptionsLock(accountId, async () => {
      const document = await findActiveSyncDocument(
        mongoStores,
        accountId,
        push.repository.id,
      );
      if (!document) return;

      const refusal = readEligibilityRefusal({ push, document });
      if (refusal) {
        await disableRepositorySync(mongoStores, accountId, refusal);
        return;
      }

      await applyPushToAccount({
        ...context,
        writeContext: { mongoStores, octokit, accountId },
        document,
        repository: {
          id: push.repository.id,
          owner: push.repository.owner.login,
          name: push.repository.name,
          defaultBranch: push.repository.default_branch,
        },
      });
    });
  }
};
