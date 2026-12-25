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
}

export const toPrAccountOptions = (
  options: AccountOptions,
): PrAccountOptions => ({
  automergeLabel: automergeLabel(options),
  skipCiLabel: skipCiLabel(options),
  checksAllowedToFail: options.checksAllowedToFail,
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
