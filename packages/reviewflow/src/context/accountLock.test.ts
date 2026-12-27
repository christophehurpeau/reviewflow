import { describe, expect, it } from "vitest";
import { lockAccount } from "./accountLock.ts";

const createDeferred = () => {
  let resolve = (): void => {};
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

describe("lockAccount", () => {
  it("runs one callback of an account at a time", async () => {
    const calls: string[] = [];
    const first = createDeferred();
    const firstLock = lockAccount(1, async () => {
      calls.push("first");
      await first.promise;
      calls.push("first done");
    });
    const secondLock = lockAccount(1, () => {
      calls.push("second");
    });
    await lockAccount(2, () => {
      calls.push("other account");
    });

    first.resolve();
    await Promise.all([firstLock, secondLock]);

    expect(calls).toEqual(["first", "other account", "first done", "second"]);
  });

  it("releases the account after an error", async () => {
    await expect(
      lockAccount(1, () => Promise.reject(new Error("failed"))),
    ).rejects.toThrow("failed");

    await expect(lockAccount(1, () => {})).resolves.toBeUndefined();
  });
});
