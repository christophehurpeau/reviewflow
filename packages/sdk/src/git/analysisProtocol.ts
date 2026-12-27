import type { AnalysisResult, AnalysisTask } from "./analysisTasks.ts";

export interface AnalysisJob {
  tasks: readonly AnalysisTask[];
}

export type AnalysisAnswer =
  | { ready: true }
  /** one per task, in their order; null: the task failed */
  | { result: AnalysisResult<AnalysisTask> | null };
