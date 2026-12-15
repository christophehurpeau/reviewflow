import type { Change, Query, SubscribeCallback } from "liwi-store";

const toDefaultChange = <Item>(
  change: Change<unknown, Item | null>,
  defaultItem: Item,
): Change<unknown, Item> => {
  switch (change.type) {
    case "initial":
      return {
        ...change,
        initial: change.initial ?? defaultItem,
        meta: { ...change.meta, total: 1 },
      };
    case "deleted":
      return { type: "updated", result: defaultItem };
    case "inserted":
    case "updated":
    default:
      return { type: change.type, result: change.result ?? defaultItem };
  }
};

/**
 * A single item query answering `defaultItem` instead of nothing, so that a
 * document not written yet reads as its default and a document deleted reads
 * as the default again.
 */
export const withDefaultItem = <Item>(
  query: Query<Item | null, any>,
  defaultItem: Item,
): Query<Item, any> => {
  const withDefaultChanges =
    (
      callback: SubscribeCallback<any, Item>,
    ): SubscribeCallback<any, Item | null> =>
    (error, changes) =>
      callback(
        error,
        changes.map((change) => toDefaultChange(change, defaultItem)),
      );

  return {
    changeParams: (params) => {
      query.changeParams(params);
    },
    changePartialParams: (params) => {
      query.changePartialParams(params);
    },
    fetch: (onFulfilled) =>
      query.fetch((queryResult) =>
        onFulfilled({
          ...queryResult,
          result: queryResult.result ?? defaultItem,
          meta: { ...queryResult.meta, total: 1 },
        }),
      ),
    fetchAndSubscribe: (callback) =>
      query.fetchAndSubscribe(withDefaultChanges(callback)),
    subscribe: (callback) => query.subscribe(withDefaultChanges(callback)),
  };
};
