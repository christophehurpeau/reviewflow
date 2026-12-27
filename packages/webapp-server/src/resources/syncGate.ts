import { ResourcesServerError } from "liwi-resources-server";
import type { RateLimiterOptions } from "../api/rateLimiter.ts";
import { createRateLimiter } from "../api/rateLimiter.ts";

/**
 * A sync lists members, teams or pull requests with the account's installation
 * token, whose github quota the bot's webhook handling shares: a member looping
 * on it would stall labels, statuses and automerge for the whole account.
 */
const defaultSyncLimits: RateLimiterOptions = {
  capacity: 3,
  refillPerSecond: 1 / 60,
};

/** the syncs of all the repositories of an account, beside one of each */
const defaultAccountLimits: RateLimiterOptions = {
  capacity: 20,
  refillPerSecond: 1 / 30,
};

export interface SyncTarget {
  /** whose installation's quota is spent */
  accountId: number;
  key: string;
}

/** runs `sync` for `key`, or joins the one already running for it */
export type SyncGate = (
  target: SyncTarget,
  sync: () => Promise<void>,
) => Promise<void>;

export const createSyncGate = (
  limits: RateLimiterOptions = defaultSyncLimits,
  accountLimits: RateLimiterOptions = defaultAccountLimits,
): SyncGate => {
  const accountLimiter = createRateLimiter(accountLimits);
  const limiter = createRateLimiter(limits);
  const running = new Map<string, Promise<void>>();

  const consume = ({ accountId, key }: SyncTarget): number | undefined => {
    const waitSeconds = limiter.consume(key);
    if (waitSeconds !== undefined) return waitSeconds;
    const accountWaitSeconds = accountLimiter.consume(String(accountId));
    if (accountWaitSeconds !== undefined) limiter.refund(key);
    return accountWaitSeconds;
  };

  return (target, sync) => {
    const { key } = target;
    const current = running.get(key);
    if (current) return current;

    const waitSeconds = consume(target);
    if (waitSeconds !== undefined) {
      return Promise.reject(
        new ResourcesServerError(
          "TOO_MANY_REQUESTS",
          `Synced a moment ago, try again in ${waitSeconds} seconds`,
        ),
      );
    }

    const started = sync().finally(() => running.delete(key));
    running.set(key, started);
    return started;
  };
};
