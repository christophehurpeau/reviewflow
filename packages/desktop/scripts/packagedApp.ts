/** Starts the packaged app without a window, and talks to its page. */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { readArchsOf } from "./appBinaries.ts";

const startTimeoutMs = 60_000;
const callTimeoutMs = 30_000;

/** Node itself may run under Rosetta, and then says that it is on Intel. */
const readMachineArch = (): string => {
  if (process.platform !== "darwin") return process.arch;
  try {
    const answer = execFileSync("sysctl", ["-n", "hw.optional.arm64"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return answer.trim() === "1" ? "arm64" : "x64";
  } catch {
    // an Intel Mac does not know of it
    return "x64";
  }
};

/** The Intel app would start under Rosetta, which macOS then tells the user. */
const checkArch = (executable: string): void => {
  const arch = readMachineArch();
  const archs = readArchsOf(executable);
  if (process.platform === "darwin" && !archs?.includes(arch)) {
    throw new Error(
      `${executable} is for ${String(archs)}, and this Mac is ${arch}`,
    );
  }
};

export const waitFor = async <Value>(
  what: string,
  timeoutMs: number,
  read: () => Promise<Value | null> | Value | null,
): Promise<Value> => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await read();
    if (value !== null) return value;
    await sleep(100);
  }
  throw new Error(`Timed out: ${what}`);
};

export const findExecutable = (): string => {
  const dist = path.join(import.meta.dirname, "../dist");
  const candidates: Partial<Record<NodeJS.Platform, string>> = {
    darwin: path.join(
      dist,
      readMachineArch() === "arm64" ? "mac-arm64" : "mac",
      "reviewflow.app/Contents/MacOS/reviewflow",
    ),
    win32: path.join(dist, "win-unpacked/reviewflow.exe"),
    linux: path.join(dist, "linux-unpacked/reviewflow"),
  };
  return candidates[process.platform] ?? "";
};

/** Free, and the next one too, which the app offers in its place. */
const findPort = async (): Promise<number> => {
  const server = createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  await new Promise((resolve) => {
    server.close(resolve);
  });
  return port;
};

interface ProcessEntry {
  pid: number;
  command: string;
}

/** Those of one start: they all name its profile. */
export const processesOf = (profile: string): ProcessEntry[] => {
  const output =
    process.platform === "win32"
      ? execFileSync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }',
          ],
          { encoding: "utf8", maxBuffer: 64 * 1_048_576 },
        )
      : execFileSync("ps", ["-Aww", "-o", "pid=,command="], {
          encoding: "utf8",
          maxBuffer: 64 * 1_048_576,
        });
  return output.split(/\r?\n/).flatMap((line) => {
    const [, pid, command] = /^\s*(\d+) (.*)$/.exec(line) ?? [];
    return pid !== undefined && command?.includes(profile)
      ? [{ pid: Number(pid), command }]
      : [];
  });
};

interface Answer {
  id?: number;
  error?: { message: string };
  result?: Record<string, unknown>;
}

export class Page {
  private readonly answers = new Map<number, (answer: Answer) => void>();
  private lastId = 0;
  private readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", ({ data }) => {
      const answer = JSON.parse(String(data)) as Answer;
      if (answer.id !== undefined) this.answers.get(answer.id)?.(answer);
    });
  }

  static async open(url: string): Promise<Page> {
    const socket = new WebSocket(url);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve);
      socket.addEventListener("error", reject);
    });
    return new Page(socket);
  }

  async send(
    method: string,
    params: object = {},
  ): Promise<Record<string, unknown>> {
    this.lastId += 1;
    const id = this.lastId;
    const answered = new Promise<Answer>((resolve) => {
      this.answers.set(id, resolve);
    });
    this.socket.send(JSON.stringify({ id, method, params }));
    const answer = await Promise.race([
      answered,
      sleep(callTimeoutMs, null, { ref: false }),
    ]);
    if (answer === null) throw new Error(`${method} did not answer`);
    if (answer.error) throw new Error(answer.error.message);
    return answer.result ?? {};
  }

  async evaluate(expression: string): Promise<unknown> {
    const { result, exceptionDetails } = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as {
      result?: { value?: unknown };
      exceptionDetails?: {
        text: string;
        exception?: { description?: string };
      };
    };
    if (exceptionDetails) {
      throw new Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text,
      );
    }
    return result?.value;
  }

  async screenshot(file: string): Promise<void> {
    const { data } = await this.send("Page.captureScreenshot", {
      format: "png",
    });
    writeFileSync(file, Buffer.from(data as string, "base64"));
  }

  close(): void {
    this.socket.close();
  }
}

/** At once: nothing is installed on quit, nor asked. */
export const endApp = (profile: string, showsLog: boolean): void => {
  const log = path.join(profile, "logs/reviewflow.log");
  if (showsLog && existsSync(log)) {
    console.log(`--- ${log}\n${readFileSync(log, "utf8")}---`);
  }
  for (const { pid } of processesOf(profile)) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // it ended with the one before
    }
  }
};

export interface StartedApp {
  page: Page;
  port: number;
  profile: string;
  pid: number;
  startMs: number;
}

/** The page of the app, once it is open. */
export const openPage = async (
  profile: string,
  port: number,
): Promise<Page> => {
  const debugPort = await waitFor("the app starts", startTimeoutMs, () => {
    const file = path.join(profile, "DevToolsActivePort");
    const [line = ""] = existsSync(file)
      ? readFileSync(file, "utf8").split("\n")
      : [];
    return line === "" ? null : line;
  });
  const url = await waitFor("the page is open", startTimeoutMs, async () => {
    const response = await fetch(`http://127.0.0.1:${debugPort}/json`);
    const targets = (await response.json()) as {
      type: string;
      url: string;
      webSocketDebuggerUrl: string;
    }[];
    return (
      targets.find(
        ({ type, url: opened }) =>
          type === "page" &&
          opened.startsWith(`http://127.0.0.1:${String(port)}`),
      )?.webSocketDebuggerUrl ?? null
    );
  });
  return Page.open(url);
};

export const startApp = async (
  executable: string,
  root: string,
  home: string,
): Promise<StartedApp> => {
  checkArch(executable);
  const profile = mkdtempSync(path.join(root, "profile-"));
  const port = await findPort();
  const variables = {
    REVIEWFLOW_APP_HOME: home,
    REVIEWFLOW_APP_PORT: String(port),
    // no request is made to GitHub as whoever runs this
    REVIEWFLOW_APP_GH_PATH: path.join(root, "no-gh"),
  };
  const args = [
    "--hidden",
    `--user-data-dir=${profile}`,
    "--remote-debugging-port=0",
  ];
  const startedAt = Date.now();
  if (process.platform === "darwin") {
    // -g keeps it behind what is being done, and -n apart from the one in use
    execFileSync("open", [
      "-g",
      "-n",
      ...Object.entries(variables).flatMap(([name, value]) => [
        "--env",
        `${name}=${value}`,
      ]),
      path.join(executable, "../../.."),
      "--args",
      ...args,
    ]);
  } else {
    spawn(executable, args, {
      env: { ...process.env, ...variables },
      stdio: "ignore",
      detached: true,
    }).unref();
  }
  try {
    const page = await openPage(profile, port);
    await waitFor("the page shows something", startTimeoutMs, async () =>
      (await page.evaluate("document.body?.innerText.trim().length > 0")) ===
      true
        ? true
        : null,
    );
    const startMs = Date.now() - startedAt;
    // not the one which mounts an AppImage
    const main = processesOf(profile).find(
      ({ command }) =>
        /[/\\]reviewflow(?:\.exe)?"? /.test(command) &&
        !command.includes("--type="),
    );
    if (!main) throw new Error("The process of the app was not found");
    return { page, port, profile, pid: main.pid, startMs };
  } catch (error) {
    endApp(profile, true);
    throw error;
  }
};
