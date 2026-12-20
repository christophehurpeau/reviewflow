import type { PullRequestDefaultOptions } from "@reviewflow/modules";
import type { AccountOptionsDocument, MongoStores } from "./mongo.ts";

/** what every code config had, frozen */
const migratedPrDefaultOptions: Readonly<PullRequestDefaultOptions> =
  Object.freeze({
    autoMerge: false,
    autoMergeWithSkipCi: false,
    deleteAfterMerge: true,
  });

type PrDefaultOptionsPath =
  | "options.prDefaultOptions"
  | "repositorySync.pending.options.prDefaultOptions";

const hasPrDefaultOptions = (options: unknown): boolean =>
  (options as { prDefaultOptions?: unknown } | undefined)?.prDefaultOptions !==
  undefined;

const findUpdates = (
  document: AccountOptionsDocument,
): Partial<Record<PrDefaultOptionsPath, PullRequestDefaultOptions>> => {
  const updates: Partial<
    Record<PrDefaultOptionsPath, PullRequestDefaultOptions>
  > = {};
  if (!hasPrDefaultOptions(document.options)) {
    updates["options.prDefaultOptions"] = { ...migratedPrDefaultOptions };
  }
  const pendingOptions = document.repositorySync?.pending?.options;
  if (pendingOptions && !hasPrDefaultOptions(pendingOptions)) {
    updates["repositorySync.pending.options.prDefaultOptions"] = {
      ...migratedPrDefaultOptions,
    };
  }
  return updates;
};

/**
 * Gives the stored options without default pull request options, and the
 * options pending a commit, the ones every code config had. Idempotent.
 */
export const migratePrDefaultOptions = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
): Promise<void> => {
  const documents = await mongoStores.accountOptions.findAll({
    $or: [
      { "options.prDefaultOptions": { $exists: false } },
      {
        "repositorySync.pending": { $exists: true },
        "repositorySync.pending.options.prDefaultOptions": { $exists: false },
      },
    ],
  });
  for (const document of documents) {
    const updates = findUpdates(document);
    if (Object.keys(updates).length === 0) continue;
    await mongoStores.accountOptions.partialUpdateByKey(document._id, {
      $set: updates,
    });
  }
};
