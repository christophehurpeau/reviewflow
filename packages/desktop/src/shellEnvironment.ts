import { execFile } from "node:child_process";
import { userInfo } from "node:os";
import {
  parseEnvironment,
  printEnvironmentCommand,
  withoutAppImage,
} from "./environment.ts";
import { log } from "./log.ts";

const defaultTimeoutMs = 5000;

interface ShellAnswer {
  output: string;
  /** null when it ended well */
  failure: string | null;
}

/** The error holds the environment printed: only what ended the shell is told. */
const describeFailure = ({
  code,
  signal,
  killed,
}: {
  code?: unknown;
  signal?: unknown;
  killed?: unknown;
}): string =>
  `code ${String(code)}, signal ${String(signal)}, killed ${String(killed)}`;

const runShell = (
  shell: string,
  environment: NodeJS.ProcessEnv,
  timeout: number,
): Promise<ShellAnswer> =>
  new Promise((resolve) => {
    execFile(
      shell,
      ["-ilc", printEnvironmentCommand],
      {
        env: environment,
        timeout,
        // an interactive shell ignores a SIGTERM
        killSignal: "SIGKILL",
        maxBuffer: 10 * 1_048_576,
      },
      (error, output) => {
        resolve({ output, failure: error && describeFailure(error) });
      },
    );
  });

/**
 * The environment of a terminal: an app started from the Finder or from a
 * launcher has a bare one, where neither gh nor git may be found.
 */
export const readShellEnvironment = async (
  environment: NodeJS.ProcessEnv = process.env,
  timeoutMs = defaultTimeoutMs,
): Promise<NodeJS.ProcessEnv> => {
  const own = withoutAppImage(environment);
  if (process.platform === "win32") return own;
  const shell = own.SHELL ?? userInfo().shell ?? "/bin/sh";
  const { output, failure } = await runShell(shell, own, timeoutMs);
  const printed = parseEnvironment(output);
  if (failure !== null || printed === null) {
    log.warn(
      `The shell did not end well (${failure ?? "no error"}): its environment was ${printed === null ? "not read" : "read"}`,
    );
  }
  return { ...own, ...printed };
};
