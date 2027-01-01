import { EventEmitter } from "node:events";
import type { AnalysisJob, AnalysisProcess } from "@reviewflow/sdk/git";

/** The part of Electron's `MessagePortMain` in use. */
export interface AnalysisPort {
  on: (event: "message", listener: (event: { data: unknown }) => void) => void;
  start: () => void;
  postMessage: (message: unknown) => void;
  close: () => void;
}

export interface AnalysisClient {
  start: () => AnalysisProcess;
  connect: (id: number, port: AnalysisPort) => void;
  exited: (id: number, code: number | null) => void;
}

interface RunningProcess {
  connect: (port: AnalysisPort) => void;
  exit: (code: number | null) => void;
}

/**
 * The server's side of the analysis processes. A utility process can start
 * none, so each one is asked of the main process, which answers with the port
 * to talk to it.
 */
export const createAnalysisClient = (
  ask: (type: "killAnalysis" | "startAnalysis", id: number) => void,
): AnalysisClient => {
  const processes = new Map<number, RunningProcess>();
  let lastId = 0;

  const start = (): AnalysisProcess => {
    lastId += 1;
    const id = lastId;
    // what the sdk listens to, as a forked process
    // oxlint-disable-next-line unicorn/prefer-event-target
    const events = new EventEmitter();
    const waiting: AnalysisJob[] = [];
    let connected: AnalysisPort | null = null;

    processes.set(id, {
      connect: (port) => {
        connected = port;
        port.on("message", ({ data }) => {
          events.emit("message", data);
        });
        port.start();
        for (const job of waiting.splice(0)) port.postMessage(job);
      },
      exit: (code) => {
        processes.delete(id);
        connected?.close();
        events.emit("exit", code);
      },
    });
    ask("startAnalysis", id);

    return {
      isRunning: () => processes.has(id),
      send: (job) => {
        if (connected === null) waiting.push(job);
        else connected.postMessage(job);
      },
      kill: () => {
        if (processes.has(id)) ask("killAnalysis", id);
      },
      on: (event: string, listener: (...args: never[]) => void) =>
        events.on(event, listener as (...args: unknown[]) => void),
      off: (event: string, listener: (...args: never[]) => void) =>
        events.off(event, listener as (...args: unknown[]) => void),
    };
  };

  return {
    start,
    connect: (id, port) => {
      const running = processes.get(id);
      if (running === undefined) port.close();
      else running.connect(port);
    },
    exited: (id, code) => {
      processes.get(id)?.exit(code);
    },
  };
};
