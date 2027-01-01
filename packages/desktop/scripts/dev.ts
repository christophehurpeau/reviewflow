/**
 * The app from its sources: the page comes from the dev server of app-expo,
 * which reloads it as it changes. The server and the windows are those of the
 * start: quit, then start again, to see a change in them. What follows is given
 * to Electron.
 */
import type { ChildProcess } from "node:child_process";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.join(import.meta.dirname, "..");
/** the one app-expo starts on, which the server trusts in development */
const pageUrl = "http://localhost:8085";
/** see `defaultPort` in src/main.ts */
const serverPort = process.env.REVIEWFLOW_APP_PORT ?? "7460";
const shell = process.platform === "win32";

const build = spawnSync(
  "pnpm",
  ["--filter", '"@reviewflow/app..."', "run", "build"].map((argument) =>
    shell ? argument : argument.replaceAll('"', ""),
  ),
  { cwd: root, stdio: "inherit", shell },
);
if (build.status !== 0) throw new Error("The server could not be built");
await import("./bundleServer.ts");

const children: ChildProcess[] = [];
const stop = (): void => {
  for (const child of children) child.kill("SIGTERM");
};

const page = spawn("pnpm", ["--filter", "@reviewflow/app-expo", "start"], {
  cwd: root,
  stdio: "inherit",
  shell,
  env: {
    ...process.env,
    BROWSER: "none",
    EXPO_PUBLIC_REVIEWFLOW_APP_SERVER: `http://127.0.0.1:${serverPort}`,
  },
});
const electron = spawn(
  createRequire(import.meta.url)("electron"),
  [root, ...process.argv.slice(2)],
  {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      DESKTOP_DEV_URL: pageUrl,
      REVIEWFLOW_APP_PORT: serverPort,
    },
  },
);
children.push(page, electron);
for (const child of children) child.on("exit", stop);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
