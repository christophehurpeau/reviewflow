import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { MongoStores } from "./mongo.ts";

/**
 * The label that asks the bot to merge a pull request: added, the bot merges
 * it or sets GitHub's auto-merge with the commit message it writes. Null when
 * the account turns automerge off or its labels have none. The bot renames
 * the repository's label to the labels' name.
 */
export const automergeLabel = (
  options: Pick<AccountOptions, "disableAutoMerge" | "labels">,
): string | null => {
  if (options.disableAutoMerge) return null;
  return options.labels.roles["merge/automerge"]?.name ?? null;
};

/**
 * The label that has the bot add `[skip ci]` to the squash commit message it
 * expects. Null along with `automergeLabel`'s reasons: without automerge, the
 * bot leaves the merge commit alone.
 */
export const skipCiLabel = (
  options: Pick<AccountOptions, "disableAutoMerge" | "labels">,
): string | null => {
  if (options.disableAutoMerge) return null;
  return options.labels.roles["merge/skip-ci"]?.name ?? null;
};

/** what reading a stored pull request takes from its account's options */
export interface PrAccountOptions {
  /** see `automergeLabel` */
  automergeLabel: string | null;
  /** see `skipCiLabel` */
  skipCiLabel: string | null;
  checksAllowedToFail: string[];
  /** the accounts whose approval an automerge waits for; null: anyone's */
  autoMergeApproverIds: number[] | null;
  /** see `isBotUser` */
  botUsers: AccountOptions["botUsers"];
}

/**
 * Whether an approval of the user is one the account's automerge may wait for.
 * GitHub knows nothing of `restrictAutoMergeTo`: an auto-merge set there on
 * another approval would not wait for one of these accounts.
 */
export const approvalReleasesAutoMerge = (
  { autoMergeApproverIds }: Pick<PrAccountOptions, "autoMergeApproverIds">,
  userId: number,
): boolean =>
  autoMergeApproverIds === null || autoMergeApproverIds.includes(userId);

export const toPrAccountOptions = (
  options: AccountOptions,
): PrAccountOptions => ({
  automergeLabel: automergeLabel(options),
  skipCiLabel: skipCiLabel(options),
  checksAllowedToFail: options.checksAllowedToFail,
  autoMergeApproverIds:
    options.restrictAutoMergeTo?.map(({ id }) => id) ?? null,
  botUsers: options.botUsers,
});

export const defaultPrAccountOptions: PrAccountOptions = toPrAccountOptions(
  defaultAccountOptions,
);

/** by account id, read from the stored options, the defaults without any */
export const readPrAccountsOptions = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
  accountIds: number[],
): Promise<Record<number, PrAccountOptions>> => {
  const documents = await mongoStores.accountOptions.findAll({
    _id: { $in: accountIds },
  });
  const optionsByAccountId = new Map(
    documents.map(({ _id, options }) => [_id, options]),
  );
  return Object.fromEntries(
    accountIds.map((accountId) => {
      const options = optionsByAccountId.get(accountId);
      return [
        accountId,
        options ? toPrAccountOptions(options) : defaultPrAccountOptions,
      ];
    }),
  );
};

export const prAccountOptionsOf = (
  accountsOptions: Readonly<Record<number, PrAccountOptions>>,
  accountId: number,
): PrAccountOptions => accountsOptions[accountId] ?? defaultPrAccountOptions;
