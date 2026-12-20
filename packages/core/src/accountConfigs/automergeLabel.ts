import type { AccountLabels } from "@reviewflow/modules";
import { defaultAccountLabels } from "@reviewflow/modules";
import type { MongoStores } from "../mongo.ts";
import defaultConfig from "./defaultConfig.ts";
import { accountConfigs } from "./index.ts";

/**
 * The label that asks the bot to merge a pull request of the account `accountId`: added,
 * the bot merges it or sets GitHub's auto-merge with the commit message it
 * writes. Null when the account's config turns automerge off or its labels
 * have none. The bot renames the repository's label to the labels' name.
 */
export const automergeLabel = (
  accountId: number,
  labels: AccountLabels,
): string | null => {
  const config = accountConfigs[accountId] ?? defaultConfig;
  if (config.disableAutoMerge === true) return null;
  return labels.roles["merge/automerge"]?.name ?? null;
};

/** the automerge label of each of `accountIds`, by account id, read from their stored labels */
export const readAutomergeLabels = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountIds: number[],
): Promise<Record<number, string | null>> => {
  const documents = await mongoStores.accountOptions.findAll({
    _id: { $in: accountIds },
  });
  const labelsByAccountId = new Map(
    documents.map(({ _id, options }) => [_id, options.labels]),
  );
  return Object.fromEntries(
    accountIds.map((accountId) => [
      accountId,
      automergeLabel(
        accountId,
        labelsByAccountId.get(accountId) ?? defaultAccountLabels,
      ),
    ]),
  );
};
