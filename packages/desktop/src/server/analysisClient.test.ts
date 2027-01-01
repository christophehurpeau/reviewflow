import { describe, expect, test, vi } from "vitest";
import type { AnalysisJob } from "@reviewflow/sdk/git";
import type { AnalysisPort } from "./analysisClient.ts";
import { createAnalysisClient } from "./analysisClient.ts";

const job: AnalysisJob = { tasks: [] };

const createPort = () => {
  let listener: ((event: { data: unknown }) => void) | null = null;
  const port = {
    on: (_event: "message", added: (event: { data: unknown }) => void) => {
      listener = added;
    },
    start: vi.fn(),
    postMessage: vi.fn(),
    close: vi.fn(),
  } satisfies AnalysisPort;
  return {
    port,
    answer: (data: unknown) => {
      listener?.({ data });
    },
  };
};

describe("createAnalysisClient", () => {
  test("asks for a process, and sends the jobs once it is connected", () => {
    const ask = vi.fn();
    const client = createAnalysisClient(ask);
    const { port, answer } = createPort();
    const onMessage = vi.fn();
    const started = client.start();
    started.on("message", onMessage);
    started.send(job);
    expect(ask.mock.calls).toEqual([["startAnalysis", 1]]);
    expect(started.isRunning()).toBe(true);

    client.connect(1, port);
    expect(port.postMessage.mock.calls).toEqual([[job]]);
    answer({ ready: true });
    expect(onMessage).toHaveBeenCalledWith({ ready: true });
  });

  test("tells every end with exit, once it no longer runs", () => {
    const client = createAnalysisClient(vi.fn());
    const { port } = createPort();
    const started = client.start();
    const codes: [number | null, boolean][] = [];
    started.on("exit", (code) => {
      codes.push([code, started.isRunning()]);
    });
    client.connect(1, port);
    client.exited(1, 9);
    client.exited(1, 9);
    expect(codes).toEqual([[9, false]]);
    expect(port.close).toHaveBeenCalledOnce();
    expect(() => {
      started.send(job);
    }).not.toThrow();
  });

  test("kills a process before it is connected, and no longer once it ended", () => {
    const ask = vi.fn();
    const client = createAnalysisClient(ask);
    const started = client.start();
    started.kill();
    client.exited(1, 9);
    started.kill();
    expect(ask.mock.calls).toEqual([
      ["startAnalysis", 1],
      ["killAnalysis", 1],
    ]);
  });

  test("closes the port of a process which already ended", () => {
    const client = createAnalysisClient(vi.fn());
    const { port } = createPort();
    client.start();
    client.exited(1, 1);
    client.connect(1, port);
    expect(port.close).toHaveBeenCalledOnce();
    expect(port.start).not.toHaveBeenCalled();
  });

  test("keeps two processes apart", () => {
    const client = createAnalysisClient(vi.fn());
    const first = client.start();
    const second = client.start();
    client.exited(1, 9);
    expect(first.isRunning()).toBe(false);
    expect(second.isRunning()).toBe(true);
  });
});
