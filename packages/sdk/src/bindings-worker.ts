import { parentPort } from "node:worker_threads";
import type { BindingsJob, BindingsJobResult } from "./git/bindingsParser.ts";
import { summarizeModule } from "./git/moduleBindings.ts";

/**
 * The worker side of `bindingsParser.ts`: its own build entry, since the
 * worker is started from a file and not from the bundle that starts it.
 */
parentPort?.on("message", ({ files }: BindingsJob) => {
  let result: BindingsJobResult;
  try {
    result = {
      summaries: files.map(({ path, source }) => summarizeModule(path, source)),
    };
  } catch (error) {
    result = {
      error: error instanceof Error ? error.message : String(error),
    };
  }
  parentPort?.postMessage(result);
});
