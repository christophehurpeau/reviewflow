import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { win32 } from "node:path";
import { env, platform } from "node:process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const timeoutMs = 30_000;
const networkTimeoutMs = 60_000;
const defaultMaxBuffer = 4 * 1024 * 1024;
const batchMaxBuffer = 256 * 1024 * 1024;

/**
 * Windows looks a bare command name up in the working directory first, here a
 * checkout whose files anyone may have committed: a `git.exe` among them would
 * run. This variable, read from the spawning process, turns that off.
 */
export const guardExecutableSearch = (
  system: NodeJS.Platform,
  environment: NodeJS.ProcessEnv,
): void => {
  if (system === "win32") environment.NoDefaultCurrentDirectoryInExePath = "1";
};

guardExecutableSearch(platform, env);

const windowsGitDirectories = [
  ["ProgramFiles", "Git\\cmd"],
  ["LOCALAPPDATA", "Programs\\Git\\cmd"],
] as const;

/**
 * A process keeps the PATH it started with, so on Windows a git installed since
 * is on it only once its folder is added here, for git and for what runs it
 * (`gh`). Nothing to do while a `git.exe` is found.
 */
export const ensureGitOnPath = (
  system: NodeJS.Platform = platform,
  environment: NodeJS.ProcessEnv = env,
  exists: (path: string) => boolean = existsSync,
): void => {
  if (system !== "win32") return;
  const key =
    environment.PATH === undefined && environment.Path !== undefined
      ? "Path"
      : "PATH";
  const path = environment[key] ?? "";
  const holdsGit = (directory: string): boolean =>
    exists(win32.join(directory, "git.exe"));
  const onPath = path
    .split(";")
    .map((directory) => directory.replaceAll('"', ""))
    .some((directory) => directory !== "" && holdsGit(directory));
  if (onPath) return;
  const installed = windowsGitDirectories
    .flatMap(([variable, directory]) => {
      const base = environment[variable];
      return base ? [win32.join(base, directory)] : [];
    })
    .find(holdsGit);
  if (installed === undefined) return;
  environment[key] = path === "" ? installed : `${path};${installed}`;
};

export interface GitOptions {
  /** a fetch, pull or push: talks to a remote */
  network?: boolean;
  /** bytes of stdout past which git is killed; 4MB unless a caller has its own budget */
  maxBuffer?: number;
  /**
   * Exit status 1 is an answer rather than a failure, as for
   * `diff --no-index`, which exits 1 when the files differ.
   */
  exitOneIsAnswer?: boolean;
  /** kills git when the caller no longer wants the answer */
  signal?: AbortSignal;
  /**
   * For a command that deletes files, which must never stop partway: killing
   * `git worktree remove` leaves a directory with half its tracked files gone,
   * which git then refuses to remove as dirty.
   *
   * - **No timeout**, and `maxBuffer`, `network` and `signal` are ignored. On a
   *   worktree with a populated `node_modules` it outlasts any read timeout.
   * - **Out of reach of the caller's signals** (Ctrl-C in a terminal, a service
   *   manager stopping the job): its own process group, and past a kill of the
   *   caller it still finishes. On Windows it has a hidden console of its own
   *   but dies with the caller, which therefore waits for
   *   `uninterruptibleGitSettled` before exiting.
   *
   * A caller that must also run its own bookkeeping afterwards holds its
   * shutdown until the promise settles.
   */
  uninterruptible?: boolean;
}

/**
 * With no terminal (a server, a background job) to answer a credential or passphrase
 * prompt, so one would hang until the timeout and then report a kill rather
 * than the reason. Refusing to prompt makes git fail at once with the reason on
 * stderr, which is what the user reads. A user's own
 * `GIT_SSH_COMMAND` is kept: it is how a custom agent or key is configured.
 */
const networkEnv = (): NodeJS.ProcessEnv => ({
  ...env,
  GIT_TERMINAL_PROMPT: "0",
  GIT_SSH_COMMAND: env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes",
});

export const gitFailedCode = "ERR_GIT_FAILED";

/**
 * git's reason, which is not always its first line: a push opens with
 * `To <remote>` and states the rejection on a ` ! [rejected]` line below, and a
 * refused fast-forward prints its `hint:` block before the `fatal:`.
 */
export const reasonLine = (stderr: string): string => {
  const lines = stderr
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  return (
    lines.find((line) => line.startsWith("! ")) ??
    lines.find((line) => /^(?:fatal|error):/.test(line)) ??
    lines.find((line) => !line.startsWith("hint:")) ??
    ""
  );
};

/**
 * A git killed by the timeout has written nothing to stderr, so without this
 * the message names the command and no reason at all.
 */
const failureReason = (error: unknown, timeout: number): string => {
  if (typeof error !== "object" || error === null) return "";
  if ("killed" in error && error.killed === true) {
    return `killed after ${String(timeout / 1000)}s without finishing`;
  }
  return "stderr" in error ? reasonLine(String(error.stderr)) : "";
};

/** git exits 1 on some errors too, which print nothing to stdout */
const isExitOneAnswer = (error: unknown): error is { stdout: string } =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 1 &&
  "stdout" in error &&
  typeof error.stdout === "string" &&
  error.stdout !== "";

/**
 * `execFile` forwards a fixed list of options to `spawn`, and `detached` is not
 * on it.
 */
const runUninterruptible = async (
  cwd: string,
  args: string[],
): Promise<string> =>
  new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd,
      env,
      // detached, Windows would give each hook a console window
      detached: platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve(stdout);
        return;
      }
      reject(
        Object.assign(new Error(`git exited with ${String(code)}`), {
          stderr,
        }),
      );
    });
  });

const uninterruptibles = new Set<Promise<string>>();

/** Resolves once the `uninterruptible` commands now running have ended. */
export const uninterruptibleGitSettled = async (): Promise<void> => {
  await Promise.allSettled(uninterruptibles);
};

const trackUninterruptible = async (
  running: Promise<string>,
): Promise<string> => {
  uninterruptibles.add(running);
  try {
    return await running;
  } finally {
    uninterruptibles.delete(running);
  }
};

/**
 * git reads are on-demand: nothing here caches, and every call names the repository it ran in so a failure is actionable.
 *
 * `execFile` with an argument array and no shell, which is what makes a branch
 * name safe to pass through: nothing here is ever interpolated into a command
 * line.
 *
 * The message keeps only one stderr line on purpose (`reasonLine`): it is
 * rendered to the user verbatim, and the rest is
 * hints.
 */
export const git = async (
  cwd: string,
  args: string[],
  options: GitOptions = {},
): Promise<string> => {
  const timeout = options.network ? networkTimeoutMs : timeoutMs;
  ensureGitOnPath();
  try {
    if (options.uninterruptible) {
      return await trackUninterruptible(runUninterruptible(cwd, args));
    }
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      timeout,
      maxBuffer: options.maxBuffer ?? defaultMaxBuffer,
      env: options.network ? networkEnv() : env,
      windowsHide: true,
      ...(options.signal === undefined ? {} : { signal: options.signal }),
    });
    return stdout;
  } catch (error) {
    if (options.exitOneIsAnswer && isExitOneAnswer(error)) return error.stdout;
    const reason = failureReason(error, timeout);
    throw Object.assign(
      new Error(
        `git ${args.join(" ")} failed in ${cwd}${reason ? `: ${reason}` : ""}`,
        { cause: error },
      ),
      { code: gitFailedCode },
    );
  }
};

/** `<request> missing`: the request echoes the path, which may contain spaces */
const unansweredHeader = / (?:missing|ambiguous)$/;

const parseBatchOutput = (
  output: Buffer,
  paths: readonly string[],
): Map<string, string> => {
  const contents = new Map<string, string>();
  let offset = 0;
  for (const path of paths) {
    const newline = output.indexOf("\n", offset);
    if (newline === -1) break;
    const header = output.toString("utf8", offset, newline);
    offset = newline + 1;
    if (unansweredHeader.test(header)) continue;
    const [, type, sizeText] = header.split(" ");
    const size = Number(sizeText);
    // past an unreadable header every offset is wrong: stop rather than misattribute
    if (!Number.isSafeInteger(size) || size < 0) break;
    if (type === "blob") {
      contents.set(path, output.toString("utf8", offset, offset + size));
    }
    offset += size + 1;
  }
  return contents;
};

/**
 * Many files of one commit from a single `git cat-file --batch`, rather than a
 * process per file. A path missing at `sha`, or naming no blob, is absent from
 * the answer. The commit must be in the checkout.
 */
export interface CatFilesOptions {
  /** kills git when the caller no longer wants the answer */
  signal?: AbortSignal;
}

export const catFiles = async (
  cwd: string,
  sha: string,
  paths: readonly string[],
  { signal }: CatFilesOptions = {},
): Promise<Map<string, string>> => {
  // a newline ends a batch request: such a path cannot be asked
  const asked = paths.filter((path) => !path.includes("\n"));
  if (asked.length === 0) return new Map();
  const args = ["cat-file", "--batch"];
  ensureGitOnPath();
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd,
      env,
      timeout: timeoutMs,
      windowsHide: true,
      ...(signal === undefined ? {} : { signal }),
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > batchMaxBuffer) {
        child.kill();
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    // git exiting before reading every request (not a repo, killed) breaks the
    // pipe; `close` reports why, an unhandled EPIPE would crash the process
    child.stdin.on("error", () => {});
    child.on("close", (code, killSignal) => {
      if (code === 0) {
        resolve(parseBatchOutput(Buffer.concat(chunks), asked));
        return;
      }
      const reason =
        killSignal === null
          ? reasonLine(stderr)
          : `killed (${killSignal}) after reading ${String(size)} bytes`;
      reject(
        Object.assign(
          new Error(
            `git ${args.join(" ")} failed in ${cwd}${reason ? `: ${reason}` : ""}`,
          ),
          { code: gitFailedCode },
        ),
      );
    });
    child.stdin.end(asked.map((path) => `${sha}:${path}\n`).join(""));
  });
};

/** For calls whose failure is an expected answer, e.g. "no remote". */
export const gitOrNull = async (
  cwd: string,
  args: string[],
  options: GitOptions = {},
): Promise<string | null> => {
  try {
    return await git(cwd, args, options);
  } catch {
    return null;
  }
};
