import { fork } from "node:child_process";
import type { StdioOptions } from "node:child_process";
import type { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import type { AnalysisAnswer, AnalysisJob } from "./analysisProtocol.ts";
import type { AnalysisResult, AnalysisTask } from "./analysisTasks.ts";

/**
 * From the sources (the sdk's own tests) the entry sits beside `src/git`; from
 * the build, beside the bundle running this code.
 */
const workerUrl = import.meta.url.endsWith(".ts")
  ? new URL("../bindings-worker.ts", import.meta.url)
  : new URL("./bindings-worker-node.mjs", import.meta.url);

/** How long one file may take, the start of the process included. */
export const defaultTaskTimeoutMs = 5000;

export interface BindingsParser {
  /**
   * The results in the order of `tasks`, null for the ones that failed, took
   * too long or crashed the parser. null past `deadline`. One call at a time.
   */
  run: <Task extends AnalysisTask>(
    tasks: readonly Task[],
    deadline: number,
  ) => Promise<(AnalysisResult<Task> | null)[] | null>;
  /** stops the process; awaited, so none outlives the read */
  close: () => Promise<void>;
}

export interface BindingsParserOptions {
  signal?: AbortSignal | undefined;
  /** `defaultTaskTimeoutMs` unless set */
  taskTimeoutMs?: number;
}

/**
 * A process running `bindings-worker`: it answers each `AnalysisJob` sent to it
 * with `message` events, after one `{ ready: true }` once it has started.
 */
export interface AnalysisProcess {
  isRunning: () => boolean;
  /** never throws: a process that cannot be written to is told by `exit` */
  send: (job: AnalysisJob) => void;
  /** at once, even in the middle of a parse; `exit` follows */
  kill: () => void;
  on: AnalysisProcessListen;
  off: AnalysisProcessListen;
}

interface AnalysisProcessListen {
  (event: "message", listener: (answer: AnalysisAnswer) => void): unknown;
  (event: "exit", listener: (code: number | null) => void): unknown;
  (event: "error", listener: (error: Error) => void): unknown;
}

type Listener = Parameters<EventEmitter["on"]>[1];

const forkAnalysisProcess = (): AnalysisProcess => {
  // `fork` passes `windowsHide` on to `spawn`, its type leaves it out
  const options = {
    serialization: "advanced" as const,
    execArgv: [],
    stdio: ["ignore", "ignore", "ignore", "ipc"] satisfies StdioOptions,
    windowsHide: true,
  };
  const child = fork(fileURLToPath(workerUrl), [], options);
  return {
    isRunning: () => child.exitCode === null && child.signalCode === null,
    send: (job) => {
      child.send(job, () => {});
    },
    kill: () => {
      child.kill("SIGKILL");
    },
    on: (event: string, listener: Listener) => child.on(event, listener),
    off: (event: string, listener: Listener) => child.off(event, listener),
  };
};

let startAnalysisProcess = forkAnalysisProcess;

/**
 * How every parser created afterwards starts its process, for a host that
 * cannot fork (an Electron utility process). `fork` unless set.
 */
export const setAnalysisProcessStarter = (
  start: () => AnalysisProcess,
): void => {
  startAnalysisProcess = start;
};

/**
 * Parses in a process of its own: `oxc-parser` is native and recursive, so a
 * file nested deep enough crashes the process it runs in, which no thread nor
 * `catch` contains. It starts with the first tasks, so a read served from the
 * cache spawns nothing, and again after a crash.
 *
 * An abort kills it, which is the only way to stop a file being parsed: the
 * process belongs to one read, so no other read loses its files.
 */
export const createBindingsParser = ({
  signal,
  taskTimeoutMs = defaultTaskTimeoutMs,
}: BindingsParserOptions = {}): BindingsParser => {
  let child: AnalysisProcess | null = null;
  let busy = false;

  const stop = async (): Promise<void> => {
    const stopped = child;
    child = null;
    if (stopped === null || !stopped.isRunning()) return;
    await new Promise<void>((resolve, reject) => {
      stopped.on("exit", () => {
        resolve();
      });
      stopped.on("error", reject);
      stopped.kill();
    });
  };

  /** The results up to the task the process stops on: all of them unless it does. */
  const ask = async <Task extends AnalysisTask>(
    tasks: readonly Task[],
    deadline: number,
  ): Promise<(AnalysisResult<Task> | null)[]> => {
    const isStarting = child === null || !child.isRunning();
    const running =
      child === null || isStarting ? startAnalysisProcess() : child;
    child = running;
    const results: (AnalysisResult<Task> | null)[] = [];

    await new Promise<void>((resolve, reject) => {
      let ready = !isStarting;
      let timer: NodeJS.Timeout | undefined;
      let stopListening = (): void => {};
      const settle = (done: () => void): void => {
        clearTimeout(timer);
        stopListening();
        done();
      };
      const giveUp = (): void => {
        settle(() => {
          stop().then(resolve, reject);
        });
      };
      const waitForNext = (): void => {
        clearTimeout(timer);
        timer = setTimeout(
          giveUp,
          Math.max(0, Math.min(taskTimeoutMs, deadline - Date.now())),
        );
      };
      const onMessage = (answer: AnalysisAnswer): void => {
        if ("ready" in answer) {
          ready = true;
          return;
        }
        results.push(answer.result as AnalysisResult<Task> | null);
        if (results.length === tasks.length) settle(resolve);
        else waitForNext();
      };
      const onExit = (code: number | null): void => {
        child = null;
        settle(() => {
          if (ready) resolve();
          else {
            reject(
              new Error(
                `the bindings process did not start: exit code ${String(code)}`,
              ),
            );
          }
        });
      };
      const onError = (error: Error): void => {
        child = null;
        settle(() => {
          reject(error);
        });
      };
      const onAbort = (): void => {
        settle(() => {
          stop().catch(() => undefined);
          reject(signal?.reason as Error);
        });
      };
      running.on("message", onMessage);
      running.on("exit", onExit);
      running.on("error", onError);
      signal?.addEventListener("abort", onAbort, { once: true });
      stopListening = () => {
        running.off("message", onMessage);
        running.off("exit", onExit);
        running.off("error", onError);
        signal?.removeEventListener("abort", onAbort);
      };
      waitForNext();
      running.send({ tasks });
    });
    return results;
  };

  const runAll = async <Task extends AnalysisTask>(
    tasks: readonly Task[],
    deadline: number,
  ): Promise<(AnalysisResult<Task> | null)[] | null> => {
    const results: (AnalysisResult<Task> | null)[] = [];
    while (results.length < tasks.length) {
      if (Date.now() > deadline) return null;
      for (const result of await ask(tasks.slice(results.length), deadline)) {
        results.push(result);
      }
      const suspect = tasks[results.length];
      if (suspect === undefined) break;
      if (Date.now() > deadline) return null;
      // its answer may only have been lost with the process: asked again alone
      const alone = await ask([suspect], deadline);
      if (alone.length === 0 && Date.now() > deadline) return null;
      results.push(alone[0] ?? null);
    }
    return results;
  };

  return {
    run: async (tasks, deadline) => {
      signal?.throwIfAborted();
      if (busy) throw new Error("one run at a time per bindings parser");
      busy = true;
      try {
        return await runAll(tasks, deadline);
      } finally {
        busy = false;
      }
    },
    close: stop,
  };
};
