import { describe, expect, it, vi } from "vitest";
import type { Changes, Query, SubscribeCallback } from "liwi-store";
import { withDefaultItem } from "./withDefaultItem.ts";

interface Item {
  _id: number;
  value: string;
}

const defaultItem: Item = { _id: 1, value: "default" };
const stored: Item = { _id: 1, value: "stored" };
const queryInfo = { keyPath: "_id" as const };

/** a query sending `changes` to its subscriber once subscribed */
const createInnerQuery = (
  result: Item | null,
  changes: Changes<number, Item | null> = [],
): Query<Item | null, any> => {
  const subscribe = (callback: SubscribeCallback<number, Item | null>) => {
    callback(null, changes);
    const stop = vi.fn();
    return {
      stop,
      cancel: stop,
      then: (onFulfilled: () => unknown) => Promise.resolve().then(onFulfilled),
    } as any;
  };
  return {
    changeParams: vi.fn(),
    changePartialParams: vi.fn(),
    fetch: (onFulfilled) =>
      Promise.resolve(
        onFulfilled({
          result,
          meta: { total: result ? 1 : 0 },
          info: queryInfo,
        }),
      ),
    fetchAndSubscribe: subscribe,
    subscribe,
  };
};

describe("withDefaultItem", () => {
  it("fetches the default item when nothing matches", async () => {
    const query = withDefaultItem(createInnerQuery(null), defaultItem);

    await expect(query.fetch((queryResult) => queryResult)).resolves.toEqual({
      result: defaultItem,
      meta: { total: 1 },
      info: queryInfo,
    });
  });

  it("fetches the stored item when it exists", async () => {
    const query = withDefaultItem(createInnerQuery(stored), defaultItem);

    await expect(query.fetch(({ result }) => result)).resolves.toEqual(stored);
  });

  it("subscribes with the default in place of no item, a deletion included", () => {
    const callback = vi.fn();
    const query = withDefaultItem(
      createInnerQuery(null, [
        { type: "initial", initial: null, meta: { total: 0 }, queryInfo },
        { type: "updated", result: stored },
        { type: "deleted", keys: [1] },
        { type: "updated", result: null },
      ]),
      defaultItem,
    );

    query.fetchAndSubscribe(callback);

    expect(callback).toHaveBeenCalledWith(null, [
      { type: "initial", initial: defaultItem, meta: { total: 1 }, queryInfo },
      { type: "updated", result: stored },
      { type: "updated", result: defaultItem },
      { type: "updated", result: defaultItem },
    ]);
  });
});
