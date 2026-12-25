import type {
  Query,
  QueryResult,
  QuerySubscription,
  SubscribeCallback,
} from "liwi-store";
import { noop, toSubscription } from "./subscriptionLimits.ts";
import { createThrottledRunner } from "./throttledRunner.ts";

export interface Rerun {
  /** throttled: a burst of changes is served by one read */
  soon: () => void;
  /** at once, or right after the read in flight */
  now: () => void;
}

export interface ComputedQueryLiveOptions {
  /** called for each subscription, with how to ask for another read; returns how to stop */
  watch: (rerun: Rerun) => () => void;
  settleMs: number;
  minIntervalMs: number;
}

export interface ComputedQueryOptions<Item> {
  /** the whole result, as of now */
  read: () => Promise<Item[]>;
  keyPath: string & keyof Item;
  /** absent: nothing is watched, a subscription gets the result once */
  live?: ComputedQueryLiveOptions;
}

const notSupported = (): never => {
  throw new Error("Method not supported.");
};

/**
 * A query whose result is computed (an aggregation, a store that is not
 * subscribable) instead of being documents a liwi subscription can follow. A
 * subscription reads the whole result again when `live.watch` asks to, and
 * sends it as an `initial` only if it differs from the last one it sent, or if
 * an error was sent since.
 *
 * The reads happen inside the query, so a slot held around it by
 * `withSubscriptionLimits` is neither released nor taken again.
 */
export const createComputedQuery = <Item>({
  read,
  keyPath,
  live,
}: ComputedQueryOptions<Item>): Query<Item[], any> => {
  const toQueryResult = (result: Item[]): QueryResult<Item[]> => ({
    result,
    meta: { total: result.length },
    info: { keyPath },
  });

  const open = (
    callback: SubscribeCallback<any, Item[]>,
    mode: "fetchAndSubscribe" | "subscribe",
  ): QuerySubscription => {
    let lastSent: string | undefined;
    let latestRead = 0;
    let isStopped = false;

    const readAndSend = async (): Promise<void> => {
      const readId = ++latestRead;
      const { result, meta, info } = toQueryResult(await read());
      if (isStopped || readId !== latestRead) return;

      const serialized = JSON.stringify(result);
      if (serialized === lastSent) return;
      lastSent = serialized;
      callback(null, [
        { type: "initial", initial: result, meta, queryInfo: info },
      ]);
    };

    const startWatching = ({
      watch,
      settleMs,
      minIntervalMs,
    }: ComputedQueryLiveOptions): (() => void) => {
      const runner = createThrottledRunner({
        run: readAndSend,
        onError: (error) => {
          if (isStopped) return;
          // the client shows the error until a result comes: the next one is
          // sent even if nothing changed
          lastSent = undefined;
          callback(error as Error, []);
        },
        settleMs,
        minIntervalMs,
      });
      const unwatch = watch({ soon: runner.request, now: runner.runNow });
      return () => {
        unwatch();
        runner.stop();
      };
    };
    const stopWatching = live ? startWatching(live) : noop;

    const first =
      mode === "fetchAndSubscribe" ? readAndSend() : Promise.resolve();
    // the failure reaches the caller through the subscription, once
    first.catch(noop);

    return toSubscription(first, () => {
      isStopped = true;
      stopWatching();
    });
  };

  return {
    changeParams: notSupported,
    changePartialParams: notSupported,
    fetch: async (onFulfilled) => onFulfilled(toQueryResult(await read())),
    fetchAndSubscribe: (callback) => open(callback, "fetchAndSubscribe"),
    subscribe: (callback) => open(callback, "subscribe"),
  };
};
