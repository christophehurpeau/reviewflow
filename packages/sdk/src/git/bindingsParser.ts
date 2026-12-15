import { Worker } from "node:worker_threads";
import type { ModuleSummary } from "./moduleBindings.ts";

export interface SourceFile {
  path: string;
  source: string;
}

export interface BindingsJob {
  files: SourceFile[];
}

export type BindingsJobResult =
  | { summaries: ModuleSummary[]; error?: undefined }
  | { error: string; summaries?: undefined };

/**
 * From the sources (the sdk's own tests) the entry sits beside `src/git`; from
 * the build, beside the bundle running this code.
 */
const workerUrl = import.meta.url.endsWith(".ts")
  ? new URL("../bindings-worker.ts", import.meta.url)
  : new URL("./bindings-worker-node.mjs", import.meta.url);

export interface BindingsParser {
  /** the summaries in the order of `files`; one call at a time */
  summarize: (files: SourceFile[]) => Promise<ModuleSummary[]>;
  /** stops the worker; awaited, so no thread outlives the read */
  close: () => Promise<void>;
}

interface Pending {
  resolve: (summaries: ModuleSummary[]) => void;
  reject: (reason: unknown) => void;
}

/**
 * Parses in a worker thread: `oxc-parser`'s `parseSync` over a whole tree
 * holds the thread for seconds, and on a server's that is every other request
 * waiting. The worker starts with the first batch, so a read served from the
 * cache spawns nothing.
 *
 * An abort terminates the worker, which is the only way to stop a batch being
 * parsed: the worker belongs to one read, so no other read loses its batch.
 */
export const createBindingsParser = (signal?: AbortSignal): BindingsParser => {
  let worker: Worker | null = null;
  let pending: Pending | null = null;

  const settle = (): Pending | null => {
    const settled = pending;
    pending = null;
    return settled;
  };

  const stop = async (): Promise<void> => {
    const stopped = worker;
    worker = null;
    await stopped?.terminate();
  };

  const onAbort = (): void => {
    settle()?.reject(signal?.reason);
    stop().catch(() => undefined);
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  const start = (): Worker => {
    const started = new Worker(workerUrl);
    started.on("message", (result: BindingsJobResult) => {
      const settled = settle();
      if (result.error === undefined) settled?.resolve(result.summaries);
      else settled?.reject(new Error(`parsing failed: ${result.error}`));
    });
    started.on("error", (error) => {
      settle()?.reject(error);
    });
    started.on("exit", (code) => {
      if (worker === started) worker = null;
      settle()?.reject(
        new Error(`the bindings worker exited with code ${String(code)}`),
      );
    });
    return started;
  };

  return {
    summarize: async (files) => {
      signal?.throwIfAborted();
      if (pending !== null) {
        throw new Error("one summarize at a time per bindings parser");
      }
      if (files.length === 0) return [];
      worker ??= start();
      const job: BindingsJob = { files };
      const running = worker;
      return new Promise<ModuleSummary[]>((resolve, reject) => {
        pending = { resolve, reject };
        running.postMessage(job);
      });
    },
    close: async () => {
      signal?.removeEventListener("abort", onAbort);
      await stop();
    },
  };
};
