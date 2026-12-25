import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ThrottledRunner } from "./throttledRunner.ts";
import { createThrottledRunner } from "./throttledRunner.ts";

const settleMs = 1000;
const minIntervalMs = 10_000;

interface Harness {
  runner: ThrottledRunner;
  /** how many runs started */
  startedCount: () => number;
  /** ends the run in flight */
  finishRun: (error?: Error) => Promise<void>;
  errors: unknown[];
}

const createHarness = (): Harness => {
  const pending: PromiseWithResolvers<undefined>[] = [];
  let started = 0;
  const errors: unknown[] = [];
  const runner = createThrottledRunner({
    run: () => {
      started++;
      const run = Promise.withResolvers<undefined>();
      pending.push(run);
      return run.promise;
    },
    onError: (error) => errors.push(error),
    settleMs,
    minIntervalMs,
  });

  return {
    runner,
    startedCount: () => started,
    finishRun: async (error) => {
      const run = pending.shift()!;
      if (error) run.reject(error);
      else run.resolve(undefined);
      await vi.advanceTimersByTimeAsync(0);
    },
    errors,
  };
};

describe("createThrottledRunner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("serves a burst of requests with one run, once it settled", async () => {
    const { runner, startedCount } = createHarness();

    runner.request();
    runner.request();
    await vi.advanceTimersByTimeAsync(settleMs - 1);
    runner.request();
    expect(startedCount()).toBe(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(startedCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(startedCount()).toBe(1);
  });

  it("waits the interval from the end of a run before the next", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.request();
    await vi.advanceTimersByTimeAsync(settleMs);
    await vi.advanceTimersByTimeAsync(3000);
    await finishRun();

    runner.request();
    await vi.advanceTimersByTimeAsync(minIntervalMs - 1);
    expect(startedCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(startedCount()).toBe(2);
  });

  it("never starts a run while another is in flight, and serves the request after it", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.request();
    await vi.advanceTimersByTimeAsync(settleMs);

    runner.request();
    runner.request();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(startedCount()).toBe(1);

    await finishRun();
    await vi.advanceTimersByTimeAsync(minIntervalMs);
    expect(startedCount()).toBe(2);
  });

  it("runs at once when asked to, whatever the last run", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.runNow();
    expect(startedCount()).toBe(1);
    await finishRun();

    runner.runNow();
    expect(startedCount()).toBe(2);
  });

  it("runs once for a throttled request overtaken by an immediate one", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.request();
    runner.runNow();
    expect(startedCount()).toBe(1);
    await finishRun();

    await vi.advanceTimersByTimeAsync(60_000);
    expect(startedCount()).toBe(1);
  });

  it("runs again right after the run in flight when asked to run at once during it", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.runNow();
    runner.request();
    runner.runNow();
    expect(startedCount()).toBe(1);

    await finishRun();
    expect(startedCount()).toBe(2);
  });

  it("reports a failed run and keeps serving requests", async () => {
    const { runner, startedCount, finishRun, errors } = createHarness();
    const failure = new Error("mongo is down");
    runner.runNow();
    await finishRun(failure);
    expect(errors).toEqual([failure]);

    runner.request();
    await vi.advanceTimersByTimeAsync(minIntervalMs);
    expect(startedCount()).toBe(2);
  });

  it("clears its timer when stopped", async () => {
    const { runner, startedCount } = createHarness();
    runner.request();

    runner.stop();

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(startedCount()).toBe(0);
  });

  it("starts nothing once stopped, even for a request made during the last run", async () => {
    const { runner, startedCount, finishRun } = createHarness();
    runner.runNow();
    runner.runNow();

    runner.stop();
    await finishRun();
    runner.request();
    runner.runNow();

    expect(vi.getTimerCount()).toBe(0);
    expect(startedCount()).toBe(1);
  });
});
