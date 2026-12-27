import type { AnalysisAnswer, AnalysisJob } from "./git/analysisProtocol.ts";
import type { AnalysisTask } from "./git/analysisTasks.ts";
import { runAnalysisTask } from "./git/analysisTasks.ts";

/**
 * The process side of `bindingsParser.ts`: its own build entry, since the
 * process is started from a file and not from the bundle that starts it. Each
 * task is answered as soon as it is done, so that what the parser made of the
 * files before the one it crashes on is not lost.
 */

const answer = (message: AnalysisAnswer): void => {
  process.send?.(message);
};

const runOrNull = (
  task: AnalysisTask,
): ReturnType<typeof runAnalysisTask> | null => {
  try {
    return runAnalysisTask(task);
  } catch {
    return null;
  }
};

process.on("message", ({ tasks }: AnalysisJob) => {
  for (const task of tasks) answer({ result: runOrNull(task) });
});
answer({ ready: true });
