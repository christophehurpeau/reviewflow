import { expect, test, vi } from "vitest";
import { stopServer } from "./stopServer.ts";

const setUp = (platform: NodeJS.Platform) => {
  const git = Promise.withResolvers<null>();
  const events: string[] = [];
  const close = vi.fn(() => {
    events.push("close");
    return Promise.resolve();
  });
  const stop = () =>
    stopServer({
      close,
      gitSettled: async () => {
        await git.promise;
        events.push("git settled");
      },
      platform,
      onClosed: () => {
        events.push("closed");
      },
    }).finally(() => events.push("exit"));
  return {
    events,
    close,
    stop,
    settleGit: () => {
      git.resolve(null);
    },
  };
};

test("waits on Windows for git, once closed", async () => {
  const { events, stop, settleGit } = setUp("win32");
  const stopped = stop();
  await vi.waitFor(() => {
    expect(events).toEqual(["close", "closed"]);
  });
  settleGit();
  await stopped;
  expect(events).toEqual(["close", "closed", "git settled", "exit"]);
});

test("waits for git even when the server does not close well", async () => {
  const { events, close, stop, settleGit } = setUp("win32");
  close.mockRejectedValue(new Error("no"));
  settleGit();
  await expect(stop()).rejects.toThrow("no");
  expect(events).toEqual(["closed", "git settled", "exit"]);
});

test.each(["darwin", "linux"] as const)(
  "leaves git to itself on %s",
  async (platform) => {
    const { events, stop } = setUp(platform);
    await stop();
    expect(events).toEqual(["close", "closed", "exit"]);
  },
);
