import { execFile } from "node:child_process";
import { userInfo } from "node:os";
import { promisify } from "node:util";
import {
  parseEnvironment,
  printEnvironmentCommand,
  withoutAppImage,
} from "./environment.ts";
import { log } from "./log.ts";

const run = promisify(execFile);
const timeoutMs = 5000;

/**
 * The environment of a terminal: an app started from the Finder or from a
 * launcher has a bare one, where neither gh nor git may be found.
 */
export const readShellEnvironment = async (): Promise<NodeJS.ProcessEnv> => {
  const own = withoutAppImage(process.env);
  if (process.platform === "win32") return own;
  const shell = own.SHELL ?? userInfo().shell ?? "/bin/sh";
  try {
    const { stdout } = await run(shell, ["-ilc", printEnvironmentCommand], {
      env: own,
      timeout: timeoutMs,
      // an interactive shell ignores a SIGTERM
      killSignal: "SIGKILL",
      maxBuffer: 10 * 1_048_576,
    });
    return { ...own, ...parseEnvironment(stdout) };
  } catch (error) {
    log.warn("The environment of the shell could not be read", error);
    return own;
  }
};
