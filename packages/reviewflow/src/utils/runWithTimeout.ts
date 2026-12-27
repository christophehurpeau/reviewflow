import { runInNewContext } from "node:vm";

export type RunWithTimeoutResult<T> =
  | { timedOut: false; value: T }
  | { timedOut: true };

const isTimeoutError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "ERR_SCRIPT_EXECUTION_TIMEOUT";

/**
 * Interrupts synchronous code, a backtracking regular expression included,
 * which no timer can: `vm` is only used for its timeout, nothing is isolated.
 */
export const runWithTimeout = <T>(
  run: () => T,
  timeoutMs: number,
): RunWithTimeoutResult<T> => {
  try {
    const value = runInNewContext(
      "run()",
      { run },
      { timeout: timeoutMs },
    ) as T;
    return { timedOut: false, value };
  } catch (error) {
    if (isTimeoutError(error)) return { timedOut: true };
    throw error;
  }
};
