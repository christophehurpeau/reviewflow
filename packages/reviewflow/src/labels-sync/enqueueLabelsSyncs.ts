import { isDeepStrictEqual } from "node:util";
import type { AccountType, MongoStores } from "@reviewflow/core";
import type { AccountLabels } from "@reviewflow/modules";

export type LabelsSyncsMongoStores = Pick<
  MongoStores,
  "accountOptions" | "labelsSyncs" | "orgs" | "repositories" | "users"
>;

/**
 * Every repository of the account but the archived ones is synced with its
 * labels again: a sync not run yet starts over. An account without
 * installation has none to run: installing imports its repositories, which
 * syncs them.
 */
export const enqueueLabelsSyncs = async (
  mongoStores: LabelsSyncsMongoStores,
  accountId: number,
  accountType: AccountType,
): Promise<void> => {
  const account =
    accountType === "Organization"
      ? await mongoStores.orgs.findByKey(accountId)
      : await mongoStores.users.findByKey(accountId);
  if (account?.installationId === undefined) return;
  const { installationId, login } = account;

  const repositories = await mongoStores.repositories.findAll({
    "account.id": accountId,
    archived: { $ne: true },
  });
  const nextAttemptAt = new Date();
  await Promise.all(
    repositories.map((repository) =>
      mongoStores.labelsSyncs.upsertOne({
        _id: repository._id,
        installationId,
        account: { id: accountId, login, type: accountType },
        attempts: 0,
        nextAttemptAt,
      }),
    ),
  );
};

/**
 * Called once options are stored: when their labels are no longer
 * `previousLabels`, every repository of the account is synced with them.
 */
export const enqueueLabelsSyncsIfChanged = async (
  mongoStores: LabelsSyncsMongoStores,
  accountId: number,
  previousLabels: AccountLabels,
): Promise<void> => {
  const document = await mongoStores.accountOptions.findByKey(accountId);
  if (!document || isDeepStrictEqual(document.options.labels, previousLabels)) {
    return;
  }
  await enqueueLabelsSyncs(mongoStores, accountId, document.accountType);
};
