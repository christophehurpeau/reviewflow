/**
 * The packaged app, started without a window, to check it without taking the
 * screen. `pnpm --filter @reviewflow/desktop run build:mac` makes it first.
 * Its home and its profile are its own, apart from those in use.
 *
 * - `node scripts/try.ts start [executable]`
 * - `node scripts/try.ts eval '<expression>'` prints what the page answers
 * - `node scripts/try.ts screenshot page.png`
 * - `node scripts/try.ts quit`
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  endApp,
  findExecutable,
  openPage,
  processesOf,
  startApp,
} from "./packagedApp.ts";

const root = path.join(tmpdir(), "reviewflow-try");
const stateFile = path.join(root, "state.json");

interface State {
  profile: string;
  port: number;
}

const readState = (): State => {
  if (!existsSync(stateFile)) throw new Error("Not started");
  return JSON.parse(readFileSync(stateFile, "utf8")) as State;
};

const quit = (): void => {
  const { profile } = readState();
  endApp(profile, false);
  rmSync(root, { recursive: true, force: true, maxRetries: 10 });
};

const start = async (executable: string): Promise<void> => {
  if (existsSync(stateFile)) {
    if (processesOf(readState().profile).length > 0) {
      throw new Error("Already started");
    }
    quit();
  }
  const home = path.join(root, "home");
  mkdirSync(home, { recursive: true });
  const { page, port, profile } = await startApp(executable, root, home);
  page.close();
  writeFileSync(stateFile, JSON.stringify({ profile, port } satisfies State));
  console.log(`Started on port ${String(port)}, in ${root}`);
};

const [command = "start", argument] = process.argv.slice(2);
if (command === "start") {
  await start(path.resolve(argument ?? findExecutable()));
} else if (command === "quit") {
  quit();
} else if (
  (command === "eval" || command === "screenshot") &&
  argument !== undefined
) {
  const { profile, port } = readState();
  const page = await openPage(profile, port);
  try {
    if (command === "screenshot") await page.screenshot(argument);
    else console.log(JSON.stringify(await page.evaluate(argument), null, 2));
  } finally {
    page.close();
  }
} else {
  throw new Error(`Unknown command: ${[command, argument].join(" ")}`);
}
