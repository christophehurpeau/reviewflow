export interface ExpiringKeys {
  has: (key: string) => boolean;
  add: (key: string) => void;
  delete: (key: string) => void;
}

/** in memory, as the rate limiters it goes with */
export const createExpiringKeys = (
  ttlMs: number,
  now: () => number = Date.now,
): ExpiringKeys => {
  const expiries = new Map<string, number>();
  let nextSweepAt = now() + ttlMs;

  const sweep = (at: number): void => {
    if (at < nextSweepAt) return;
    nextSweepAt = at + ttlMs;
    for (const [key, expiresAt] of expiries) {
      if (expiresAt <= at) expiries.delete(key);
    }
  };

  return {
    has: (key) => (expiries.get(key) ?? 0) > now(),
    add: (key) => {
      const at = now();
      sweep(at);
      expiries.set(key, at + ttlMs);
    },
    delete: (key) => {
      expiries.delete(key);
    },
  };
};
