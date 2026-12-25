export interface ThrottledRunnerOptions {
  run: () => Promise<void>;
  onError: (error: unknown) => void;
  /** waited after the first request of a burst, so one run serves the burst */
  settleMs: number;
  /** from the end of a run to the start of the next throttled one */
  minIntervalMs: number;
}

export interface ThrottledRunner {
  /** a run after `settleMs`, and no sooner than `minIntervalMs` after the last one */
  request: () => void;
  /** a run at once, or right after the one in flight */
  runNow: () => void;
  /** no run starts any more; the one in flight is left to finish */
  stop: () => void;
}

type RequestedDuringRun = "none" | "now" | "throttled";

/**
 * Runs never overlap, and a request is never lost: one made during a run is
 * served by another run after it.
 */
export const createThrottledRunner = ({
  run,
  onError,
  settleMs,
  minIntervalMs,
}: ThrottledRunnerOptions): ThrottledRunner => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isRunning = false;
  let requestedDuringRun: RequestedDuringRun = "none";
  let lastRunEndedAt = Number.NEGATIVE_INFINITY;
  let isStopped = false;

  const clearTimer = (): void => {
    clearTimeout(timer);
    timer = undefined;
  };

  const schedule = (start: () => void): void => {
    if (timer !== undefined) return;
    const untilNextAllowed = lastRunEndedAt + minIntervalMs - Date.now();
    timer = setTimeout(start, Math.max(settleMs, untilNextAllowed));
  };

  const start = (): void => {
    clearTimer();
    isRunning = true;
    run()
      .catch(onError)
      .finally(() => {
        isRunning = false;
        lastRunEndedAt = Date.now();
        const requested = requestedDuringRun;
        requestedDuringRun = "none";
        if (isStopped) return;
        if (requested === "now") start();
        else if (requested === "throttled") schedule(start);
      });
  };

  return {
    request: () => {
      if (isStopped) return;
      if (!isRunning) schedule(start);
      else if (requestedDuringRun === "none") requestedDuringRun = "throttled";
    },
    runNow: () => {
      if (isStopped) return;
      if (isRunning) requestedDuringRun = "now";
      else start();
    },
    stop: () => {
      isStopped = true;
      clearTimer();
    },
  };
};
