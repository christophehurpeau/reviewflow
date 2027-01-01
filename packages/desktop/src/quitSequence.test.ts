import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { QuitHost } from "./quitSequence.ts";
import { createQuitSequence, sessionEndMs } from "./quitSequence.ts";

const setUp = ({ unsaved = false, leaves = true } = {}) => {
  const events: string[] = [];
  const stopped = Promise.withResolvers<null>();
  const host = {
    hasUnsavedEdits: vi.fn(() => Promise.resolve(unsaved)),
    askToLeave: vi.fn(() => Promise.resolve(leaves)),
    flushStorage: vi.fn(() => {
      events.push("flush");
    }),
    stopServer: vi.fn(async () => {
      events.push("stop");
      await stopped.promise;
      events.push("stopped");
    }),
    letClose: vi.fn((mayClose: boolean) => {
      events.push(mayClose ? "let close" : "keep open");
    }),
    quit: vi.fn(() => {
      events.push("quit");
    }),
  } satisfies QuitHost;
  const onError = vi.fn();
  return {
    host,
    events,
    onError,
    sequence: createQuitSequence(host, onError),
    endWrites: () => {
      stopped.resolve(null);
    },
  };
};

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

describe("request", () => {
  test("waits for the writes, then quits", async () => {
    const { sequence, events, endWrites } = setUp();
    expect(await sequence.request()).toBe(true);
    await settle();
    expect(events).toEqual(["flush", "stop"]);
    expect(sequence.canQuit()).toBe(false);
    endWrites();
    await settle();
    expect(events).toEqual(["flush", "stop", "stopped", "let close", "quit"]);
    expect(sequence.canQuit()).toBe(true);
  });

  test("asks once about the edits which are not saved", async () => {
    const { sequence, host } = setUp({ unsaved: true });
    expect(await Promise.all([sequence.request(), sequence.request()])).toEqual(
      [true, true],
    );
    await sequence.request();
    expect(host.askToLeave).toHaveBeenCalledOnce();
    expect(host.stopServer).toHaveBeenCalledOnce();
  });

  test("stops nothing when the user stays, and can be asked again", async () => {
    const { sequence, host, events, endWrites } = setUp({
      unsaved: true,
      leaves: false,
    });
    expect(await sequence.request()).toBe(false);
    await settle();
    expect(events).toEqual([]);
    expect(sequence.canQuit()).toBe(false);

    host.askToLeave.mockResolvedValue(true);
    endWrites();
    expect(await sequence.request()).toBe(true);
    await settle();
    expect(host.quit).toHaveBeenCalledOnce();
  });

  test("quits all the same when the server does not stop well", async () => {
    const { sequence, host, onError } = setUp();
    host.stopServer.mockRejectedValue(new Error("no server"));
    await sequence.request();
    await settle();
    expect(onError).toHaveBeenCalledOnce();
    expect(host.quit).toHaveBeenCalledOnce();
  });
});

test("a signal asks nothing, even under a question", async () => {
  const { sequence, host, endWrites } = setUp({ unsaved: true });
  host.askToLeave.mockReturnValue(new Promise(() => {}));
  const asked = vi.fn();
  sequence.request().then(asked, asked);
  await settle();
  endWrites();
  sequence.requestWithoutQuestion();
  sequence.requestWithoutQuestion();
  await settle();
  expect(asked).not.toHaveBeenCalled();
  expect(host.stopServer).toHaveBeenCalledOnce();
  expect(host.quit).toHaveBeenCalledOnce();
});

describe("an update", () => {
  test("is waited for by who quits meanwhile, without a question", async () => {
    const { sequence, host, events, endWrites } = setUp({ unsaved: true });
    const prepared = sequence.prepare().then(() => events.push("prepared"));
    expect(await sequence.request()).toBe(true);
    sequence.requestWithoutQuestion();
    await settle();
    expect(events).toEqual(["flush", "stop"]);
    endWrites();
    await prepared;
    expect(events).toEqual([
      "flush",
      "stop",
      "stopped",
      "let close",
      "prepared",
    ]);
    expect(host.askToLeave).not.toHaveBeenCalled();
    // the installer does
    expect(host.quit).not.toHaveBeenCalled();
  });

  test("which fails leaves an app which quits as before", async () => {
    const { sequence, host, endWrites } = setUp({ unsaved: true });
    endWrites();
    await sequence.prepare();
    sequence.cancel();
    expect(sequence.canQuit()).toBe(false);
    expect(host.letClose).toHaveBeenLastCalledWith(false);

    await sequence.request();
    await settle();
    expect(host.askToLeave).toHaveBeenCalledOnce();
    expect(host.stopServer).toHaveBeenCalledTimes(2);
    expect(host.quit).toHaveBeenCalledOnce();
  });
});

describe("the end of the session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("lets the app end, with its server", () => {
    const { sequence, events } = setUp({ unsaved: true });
    sequence.endSession();
    expect(sequence.canQuit()).toBe(true);
    expect(events).toEqual(["flush", "let close"]);
  });

  test("cancelled, leaves an app which quits as before", () => {
    const { sequence, host } = setUp();
    sequence.endSession();
    vi.advanceTimersByTime(sessionEndMs);
    expect(sequence.canQuit()).toBe(false);
    expect(host.letClose).toHaveBeenLastCalledWith(false);
    expect(host.stopServer).not.toHaveBeenCalled();
  });
});
