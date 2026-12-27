import { describe, expect, it, vi } from "vitest";
import { createSyncGate } from "./syncGate.ts";

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
};

const org1 = { accountId: 1, key: "org:1" };
const org2 = { accountId: 2, key: "org:2" };

describe("createSyncGate", () => {
  it("bounds the syncs of all the repositories of an account", async () => {
    const gate = createSyncGate(
      { capacity: 1, refillPerSecond: 1 / 60, now: () => 0 },
      { capacity: 2, refillPerSecond: 1 / 60, now: () => 0 },
    );
    const sync = vi.fn(() => Promise.resolve());
    const repositoryOf = (accountId: number, id: number) => ({
      accountId,
      key: `repository:${id}`,
    });

    await gate(repositoryOf(1, 10), sync);
    await gate(repositoryOf(1, 11), sync);
    await expect(gate(repositoryOf(1, 12), sync)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await gate(repositoryOf(2, 20), sync);

    expect(sync).toHaveBeenCalledTimes(3);
  });

  it("joins the sync already running for the same key", async () => {
    const gate = createSyncGate({ capacity: 1, refillPerSecond: 1 / 60 });
    const running = deferred();
    const sync = vi.fn(() => running.promise);

    const first = gate(org1, sync);
    const second = gate(org1, sync);
    running.resolve();

    await expect(Promise.all([first, second])).resolves.toEqual([
      undefined,
      undefined,
    ]);
    expect(sync).toHaveBeenCalledOnce();
  });

  it("refuses a key past its budget, and leaves the other keys alone", async () => {
    let now = 0;
    const gate = createSyncGate({
      capacity: 2,
      refillPerSecond: 1 / 60,
      now: () => now,
    });
    const sync = vi.fn(() => Promise.resolve());

    await gate(org1, sync);
    await gate(org1, sync);
    await expect(gate(org1, sync)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Synced a moment ago, try again in 60 seconds",
    });
    await gate(org2, sync);
    expect(sync).toHaveBeenCalledTimes(3);

    now = 60_000;
    await gate(org1, sync);
    expect(sync).toHaveBeenCalledTimes(4);
  });

  it("runs again once a failed sync settled", async () => {
    const gate = createSyncGate({ capacity: 2, refillPerSecond: 1 / 60 });
    const sync = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("bot down"))
      .mockResolvedValueOnce();

    await expect(gate(org1, sync)).rejects.toThrow("bot down");
    await expect(gate(org1, sync)).resolves.toBeUndefined();
  });
});
