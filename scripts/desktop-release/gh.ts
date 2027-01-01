import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** Runs the GitHub CLI and returns what it prints. */
export type Gh = (args: string[]) => Promise<string>;

const execFileAsync = promisify(execFile);

export const runGh: Gh = async (args) => {
  const { stdout } = await execFileAsync("gh", args, {
    maxBuffer: 64 * 1024 * 1024,
  });
  return stdout;
};

export const formatGhCall = (args: string[]): string =>
  ["gh", ...args]
    .map((arg) =>
      /^[\w./:=?&-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`,
    )
    .join(" ");

const isNotFound = (error: unknown): boolean =>
  error instanceof Error && error.message.includes("HTTP 404");

/** `null` when GitHub answers it does not exist. */
export const readOptionalJson = async <T>(
  gh: Gh,
  path: string,
): Promise<T | null> => {
  let content: string;
  try {
    content = await gh(["api", path]);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  return JSON.parse(content) as T;
};
