// signals are emitted by a process, which is an emitter
/* oxlint-disable unicorn/prefer-event-target */
import { EventEmitter } from "node:events";
import { describe, expect, test, vi } from "vitest";
import { exitAfterGit } from "./exitAfterGit.ts";

const setup = (system: NodeJS.Platform) => {
  let settle = (): void => {};
  const settled = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const emitter = new EventEmitter();
  const exit = vi.fn();
  exitAfterGit({
    system,
    target: {
      once: (signal, listener) => emitter.once(signal, listener),
      exit,
    },
    gitSettled: () => settled,
  });
  return { emitter, exit, settle };
};

describe("exitAfterGit", () => {
  test("exits once git has ended, on Windows", async () => {
    const { emitter, exit, settle } = setup("win32");

    emitter.emit("SIGINT");
    expect(exit).not.toHaveBeenCalled();
    settle();
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalled();
    });
    expect(emitter.listenerCount("SIGINT")).toBe(0);
  });

  test("leaves the signals alone elsewhere", () => {
    const { emitter } = setup("darwin");
    expect(emitter.eventNames()).toEqual([]);
  });
});
