import type { AccountLabels } from "@reviewflow/modules";
import { reloadAccountOptions } from "../context/accountContexts.ts";
import type { LabelsSyncsMongoStores } from "../labels-sync/enqueueLabelsSyncs.ts";
import { enqueueLabelsSyncsIfChanged } from "../labels-sync/enqueueLabelsSyncs.ts";

/**
 * Makes the account's contexts read the options just stored and, when their
 * labels are no longer `previousLabels`, syncs every repository of the
 * account with them.
 */
export const accountOptionsStored = async (
  mongoStores: LabelsSyncsMongoStores,
  accountId: number,
  previousLabels: AccountLabels,
): Promise<void> => {
  await reloadAccountOptions(accountId);
  await enqueueLabelsSyncsIfChanged(mongoStores, accountId, previousLabels);
};
