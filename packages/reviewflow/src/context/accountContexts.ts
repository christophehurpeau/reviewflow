import type { AccountContext } from "./accountContext.ts";

// keyed by the immutable account id: a login can be renamed, then registered
// by another account
export const accountContextsPromise = new Map<
  number,
  Promise<AccountContext>
>();
export const accountContexts = new Map<number, AccountContext>();

/**
 * Makes the account's context, and the repo contexts inheriting it, read the
 * options stored since it was built. A context still initialising may have
 * read them before they were stored: it reads them again once built. Without
 * a context, the next one reads them anyway.
 */
export const reloadAccountOptions = async (
  accountId: number,
): Promise<void> => {
  const builtAccountContext = accountContexts.get(accountId);
  if (builtAccountContext) {
    await builtAccountContext.reloadOptions();
    return;
  }
  const initialisingAccountContext = await accountContextsPromise
    .get(accountId)
    ?.catch(() => undefined);
  await initialisingAccountContext?.reloadOptions();
};
