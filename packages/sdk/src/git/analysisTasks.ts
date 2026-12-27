import {
  exportedBindings,
  exportedNames,
  importSpecifiers,
  starSpecifiers,
  summarizeModule,
  touchedExports,
} from "./moduleBindings.ts";
import type {
  LineRange,
  ModuleSummary,
  TouchedExports,
} from "./moduleBindings.ts";

export interface SourceFile {
  path: string;
  source: string;
}

export interface SummaryTask extends SourceFile {
  kind: "summary";
}

export interface ImportsTask extends SourceFile {
  kind: "imports";
}

export interface TouchedTask extends SourceFile {
  kind: "touched";
  /** the file before the change; null for a new one */
  baseSource: string | null;
  touchedLines: readonly LineRange[];
}

export type AnalysisTask = ImportsTask | SummaryTask | TouchedTask;

interface AnalysisResults {
  imports: string[];
  summary: ModuleSummary;
  touched: TouchedExports;
}

export type AnalysisResult<Task extends AnalysisTask> =
  AnalysisResults[Task["kind"]];

const readTouched = ({
  path,
  source,
  baseSource,
  touchedLines,
}: TouchedTask): TouchedExports => {
  const base = baseSource === null ? null : exportedBindings(path, baseSource);
  return touchedExports({
    path,
    source,
    touchedLines,
    baseExports: base === null ? [] : exportedNames(base),
    baseStars: base === null ? [] : starSpecifiers(base.reExports),
  });
};

export const runAnalysisTask = (
  task: AnalysisTask,
): AnalysisResult<AnalysisTask> => {
  switch (task.kind) {
    case "imports":
      return importSpecifiers(task.path, task.source);
    case "summary":
      return summarizeModule(task.path, task.source);
    case "touched":
      return readTouched(task);
    default:
      return task satisfies never;
  }
};
