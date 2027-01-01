import { beforeEach, describe, expect, test, vi } from "vitest";
import { createAppServer } from "./appServer.ts";
import type { MainWindow } from "./mainWindow.ts";
import type { ServerProcess } from "./serverProcess.ts";
import { startServerProcess } from "./serverProcess.ts";

vi.mock("./applicationMenu.ts", () => ({ showLogs: vi.fn() }));
vi.mock("./log.ts", () => ({ log: { info: vi.fn(), error: vi.fn() } }));
vi.mock("./shellEnvironment.ts", () => ({
  readShellEnvironment: () => Promise.resolve({}),
}));
vi.mock("./serverProcess.ts", () => ({ startServerProcess: vi.fn() }));

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

const createProcess = () => {
  const exit = Promise.withResolvers<null>();
  const exited = exit.promise.then(() => {});
  return {
    started: {
      listen: (port) =>
        Promise.resolve({ url: `http://127.0.0.1:${String(port)}` }),
      stop: vi.fn(() => exited),
      exited,
    } satisfies ServerProcess,
    exit: () => {
      exit.resolve(null);
    },
  };
};

const setUp = () => {
  const ask = vi.fn<MainWindow["ask"]>();
  const open = vi.fn<MainWindow["open"]>();
  const quit = vi.fn(() => Promise.resolve(true));
  const server = createAppServer({
    ports: [7450, 7451],
    mainWindow: { ask, open } as unknown as MainWindow,
    devUrl: null,
    quit,
  });
  return { server, ask, open, quit };
};

beforeEach(() => {
  vi.mocked(startServerProcess).mockReset();
});

describe("stop", () => {
  test("called twice, waits twice for the same writes", async () => {
    const { started, exit } = createProcess();
    vi.mocked(startServerProcess).mockReturnValue(started);
    const { server } = setUp();
    await server.start();
    const ended: string[] = [];
    const stopped = Promise.all([
      server.stop().then(() => ended.push("first")),
      server.stop().then(() => ended.push("second")),
    ]);
    await settle();
    expect(ended).toEqual([]);
    exit();
    await stopped;
    expect(ended).toEqual(["first", "second"]);
    expect(started.stop).toHaveBeenCalledOnce();
  });

  test("lets it start again, then stop again", async () => {
    const first = createProcess();
    const second = createProcess();
    vi.mocked(startServerProcess)
      .mockReturnValueOnce(first.started)
      .mockReturnValueOnce(second.started);
    const { server, ask } = setUp();
    await server.start();
    first.exit();
    await server.stop();
    expect(server.url()).toBeNull();
    await server.start();
    expect(server.url()).toBe("http://127.0.0.1:7450");
    second.exit();
    await server.stop();
    expect(second.started.stop).toHaveBeenCalledOnce();
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("a server which stops by itself", () => {
  test("is started again on demand", async () => {
    const first = createProcess();
    const second = createProcess();
    vi.mocked(startServerProcess)
      .mockReturnValueOnce(first.started)
      .mockReturnValueOnce(second.started);
    const { server, ask, open } = setUp();
    await server.start();
    ask.mockResolvedValue(0);
    first.exit();
    await settle();
    expect(ask).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledTimes(2);
    expect(server.url()).toBe("http://127.0.0.1:7450");
  });

  test("is asked about again when the user does not quit after all", async () => {
    const first = createProcess();
    const second = createProcess();
    vi.mocked(startServerProcess)
      .mockReturnValueOnce(first.started)
      .mockReturnValueOnce(second.started);
    const { server, ask, quit } = setUp();
    await server.start();
    ask.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
    quit.mockResolvedValueOnce(false);
    first.exit();
    await settle();
    expect(quit).toHaveBeenCalledOnce();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(server.url()).toBe("http://127.0.0.1:7450");
  });
});
