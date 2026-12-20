import { matchesAnyNamePattern } from "@reviewflow/modules";

/** `ignoredRepositories`: the option, see `matchesNamePattern` */
export const shouldIgnoreRepo = (
  repoName: string,
  ignoredRepositories: readonly string[],
): boolean => {
  if (repoName === "reviewflow-test") {
    return process.env.REVIEWFLOW_NAME !== "reviewflow-dev";
  }
  return matchesAnyNamePattern(ignoredRepositories, repoName);
};
