import { Lock } from "lock";

const lock = Lock();

interface LockAccountLog {
  info: (details: Record<string, unknown>, message: string) => void;
}

/**
 * Serializes what writes the members and teams of an account, whether or not
 * its context is built. Not reentrant.
 */
export const lockAccount = (
  accountId: number,
  callback: () => Promise<void> | void,
  log?: LockAccountLog,
): Promise<void> =>
  new Promise((resolve, reject) => {
    const logInfos = { accountId };
    log?.info(logInfos, "lock: try to lock account");
    // oxlint-disable-next-line typescript/no-misused-promises
    lock(String(accountId), async (createReleaseCallback) => {
      const release = createReleaseCallback(() => {});
      log?.info(logInfos, "lock: lock account acquired");
      try {
        await callback();
      } catch (error) {
        log?.info(logInfos, "lock: release account (with error)");
        release();
        // oxlint-disable-next-line typescript/prefer-promise-reject-errors
        reject(error);
        return;
      }
      log?.info(logInfos, "lock: release account");
      release();
      resolve();
    });
  });
