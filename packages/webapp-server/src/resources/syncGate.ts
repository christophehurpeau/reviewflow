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

/** runs `sync` for `key`, or joins the one already running for it */
export type SyncGate = (
  key: string,
  sync: () => Promise<void>,
) => Promise<void>;

export const createSyncGate = (
  limits: RateLimiterOptions = defaultSyncLimits,
): SyncGate => {
  const limiter = createRateLimiter(limits);
  const running = new Map<string, Promise<void>>();

  return (key, sync) => {
    const current = running.get(key);
    if (current) return current;

    const waitSeconds = limiter.consume(key);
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
