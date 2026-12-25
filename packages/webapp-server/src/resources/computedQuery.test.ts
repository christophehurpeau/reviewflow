import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { QuerySubscription, SubscribeCallback } from "liwi-store";
import type { Rerun } from "./computedQuery.ts";
import { createComputedQuery } from "./computedQuery.ts";

interface Row {
  id: number;
  count: number;
}

const settleMs = 1000;
const minIntervalMs = 10_000;

interface Harness {
  setRows: (rows: Row[]) => void;
  read: ReturnType<typeof vi.fn<() => Promise<Row[]>>>;
  /** what the watched source would call */
  rerun: () => Rerun;
  isWatching: () => boolean;
  received: Parameters<SubscribeCallback<any, Row[]>>[];
  /** the results sent, oldest first */
  sent: () => unknown[];
  /** wrapped: a subscription is a thenable, returned bare it would be awaited away */
  open: (
    mode?: "fetchAndSubscribe" | "subscribe",
  ) => Promise<{ subscription: QuerySubscription }>;
  fetch: () => Promise<unknown>;
}

const createHarness = ({ isLive = true } = {}): Harness => {
  let rows: Row[] = [{ id: 1, count: 1 }];
  let rerun: Rerun | undefined;
  const received: Harness["received"] = [];
  const read = vi.fn(() => Promise.resolve(structuredClone(rows)));
  const query = createComputedQuery<Row>({
    read,
    keyPath: "id",
    ...(isLive
      ? {
          live: {
            watch: (given) => {
              rerun = given;
              return () => {
                rerun = undefined;
              };
            },
            settleMs,
            minIntervalMs,
          },
        }
      : {}),
  });

  return {
    setRows: (next) => {
      rows = next;
    },
    read,
    rerun: () => rerun!,
    isWatching: () => rerun !== undefined,
    received,
    sent: () =>
      received.flatMap(([, changes]) =>
        changes.map((change) => change.type === "initial" && change.initial),
      ),
    open: async (mode = "fetchAndSubscribe") => {
      const subscription = query[mode]((...args) => received.push(args));
      await subscription;
      return { subscription };
    },
    fetch: () => query.fetch((result) => result),
  };
};

describe("createComputedQuery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("fetches the result with its total and key path", async () => {
    const harness = createHarness();

    expect(await harness.fetch()).toEqual({
      result: [{ id: 1, count: 1 }],
      meta: { total: 1 },
      info: { keyPath: "id" },
    });
  });

  it("sends the result as an initial when a subscription opens", async () => {
    const harness = createHarness();

    await harness.open();

    expect(harness.received).toEqual([
      [
        null,
        [
          {
            type: "initial",
            initial: [{ id: 1, count: 1 }],
            meta: { total: 1 },
            queryInfo: { keyPath: "id" },
          },
        ],
      ],
    ]);
  });

  it("sends nothing when opened without its initial result, then the first change", async () => {
    const harness = createHarness();

    await harness.open("subscribe");
    expect(harness.received).toEqual([]);

    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.sent()).toEqual([[{ id: 1, count: 1 }]]);
  });

  it("reads once for a burst of changes, and sends the whole new result", async () => {
    const harness = createHarness();
    await harness.open();
    harness.setRows([{ id: 1, count: 2 }]);

    harness.rerun().soon();
    harness.rerun().soon();
    harness.rerun().soon();
    await vi.advanceTimersByTimeAsync(settleMs);

    expect(harness.read).toHaveBeenCalledTimes(2);
    expect(harness.sent()).toEqual([
      [{ id: 1, count: 1 }],
      [{ id: 1, count: 2 }],
    ]);
  });

  it("does not send again a result equal to the last one sent", async () => {
    const harness = createHarness();
    await harness.open();

    harness.rerun().soon();
    await vi.advanceTimersByTimeAsync(settleMs);

    expect(harness.read).toHaveBeenCalledTimes(2);
    expect(harness.received).toHaveLength(1);
  });

  it("drops a read overtaken by a later one", async () => {
    const harness = createHarness();
    const slow = Promise.withResolvers<Row[]>();
    harness.read.mockReturnValueOnce(slow.promise);
    const opening = harness.open();

    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);
    slow.resolve([{ id: 1, count: 99 }]);
    await opening;

    expect(harness.sent()).toEqual([[{ id: 1, count: 1 }]]);
  });

  it("gives a failed reread to the callback and keeps watching", async () => {
    const harness = createHarness();
    await harness.open();
    const failure = new Error("mongo is down");
    harness.read.mockRejectedValueOnce(failure);

    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.received.at(-1)).toEqual([failure, []]);

    harness.setRows([{ id: 1, count: 3 }]);
    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);
    expect(harness.sent().at(-1)).toEqual([{ id: 1, count: 3 }]);
  });

  it("sends an unchanged result again after a failed reread, to clear the error", async () => {
    const harness = createHarness();
    await harness.open();
    harness.read.mockRejectedValueOnce(new Error("mongo is down"));
    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);

    harness.rerun().now();
    await vi.advanceTimersByTimeAsync(0);

    expect(harness.sent()).toEqual([
      [{ id: 1, count: 1 }],
      [{ id: 1, count: 1 }],
    ]);
  });

  it("rejects the subscription whose first read fails", async () => {
    const harness = createHarness();
    harness.read.mockRejectedValueOnce(new Error("mongo is down"));

    await expect(harness.open()).rejects.toThrow("mongo is down");
  });

  it("stops watching, clears its timer and sends nothing once stopped", async () => {
    const harness = createHarness();
    const { subscription } = await harness.open();
    const { soon } = harness.rerun();
    soon();
    harness.setRows([{ id: 1, count: 2 }]);

    subscription.stop();
    soon();

    expect(harness.isWatching()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.read).toHaveBeenCalledTimes(1);
    expect(harness.received).toHaveLength(1);
  });

  it("sends nothing for a read still in flight when stopped", async () => {
    const harness = createHarness();
    const { subscription } = await harness.open();
    const slow = Promise.withResolvers<Row[]>();
    harness.read.mockReturnValueOnce(slow.promise);
    harness.rerun().now();

    subscription.stop();
    slow.resolve([{ id: 1, count: 2 }]);
    await vi.advanceTimersByTimeAsync(0);

    expect(harness.received).toHaveLength(1);
  });

  describe("without anything to watch", () => {
    it("sends the result once to a subscription", async () => {
      const harness = createHarness({ isLive: false });

      const { subscription } = await harness.open();
      await vi.advanceTimersByTimeAsync(60_000);
      subscription.stop();

      expect(harness.sent()).toEqual([[{ id: 1, count: 1 }]]);
      expect(harness.read).toHaveBeenCalledTimes(1);
    });
  });
});
