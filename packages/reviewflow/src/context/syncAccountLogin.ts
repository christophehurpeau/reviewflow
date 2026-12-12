import type { AccountInfo, MongoStores } from "@reviewflow/core";

type AccountStore = MongoStores["orgs"] | MongoStores["users"];

const getAccountStore = (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): AccountStore =>
  accountInfo.type === "Organization" ? mongoStores.orgs : mongoStores.users;

/**
 * GitHub lets anyone register a renamed account's login at once, while the
 * stored document of the renamed account keeps it until its next event. The
 * login index is unique, so that stale holder gets a login no GitHub account
 * can have (`~` is not allowed in one) before `account` takes it.
 */
export const releaseStaleLogin = async (
  store: AccountStore,
  account: Pick<AccountInfo, "id" | "login">,
): Promise<void> => {
  const staleHolder = await store.findOne({
    login: account.login,
    _id: { $ne: account.id },
  });
  if (!staleHolder) return;

  await store.partialUpdateByKey(staleHolder._id, {
    $set: { login: `${account.login}~stale-${staleHolder._id}` },
  });
};

/** Writes the login of the event on the stored account, after a rename. */
export const syncAccountLogin = async (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): Promise<void> => {
  const store = getAccountStore(mongoStores, accountInfo);
  const account = await store.findByKey(accountInfo.id);
  if (!account || account.login === accountInfo.login) return;

  await releaseStaleLogin(store, accountInfo);
  await store.partialUpdateByKey(accountInfo.id, {
    $set: { login: accountInfo.login },
  });
};
