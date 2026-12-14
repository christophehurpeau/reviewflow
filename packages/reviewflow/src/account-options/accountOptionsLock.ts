const tails = new Map<number, Promise<void>>();

/**
 * Runs `callback` once every write of the account's options started before it
 * has settled, whatever its outcome. Every write of the stored options, from
 * the internal api or from a push to the sync repository, goes through it:
 * each one reads the document and the file's sha it expects, then commits.
 */
export const withAccountOptionsLock = <Result>(
  accountId: number,
  callback: () => Promise<Result>,
): Promise<Result> => {
  const previous = tails.get(accountId) ?? Promise.resolve();
  const run = previous.then(callback);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(accountId, tail);
  tail.then(() => {
    if (tails.get(accountId) === tail) tails.delete(accountId);
  });
  return run;
};
