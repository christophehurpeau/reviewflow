import {
  appendFileSync,
  mkdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { inspect } from "node:util";
import { app } from "electron";

const maxSize = 5 * 1_048_576;

export const logPath = (): string =>
  join(app.getPath("logs"), "reviewflow.log");

/** Never throws: a full disk does not stop the app. */
export const writeToLog = (text: string): void => {
  if (!app.isPackaged) process.stderr.write(text);
  try {
    appendFileSync(logPath(), text);
  } catch {
    // nowhere to tell it
  }
};

/** One file before this one is kept, once it is too big. */
export const openLog = (): void => {
  const path = logPath();
  try {
    mkdirSync(dirname(path), { recursive: true });
    if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > maxSize) {
      renameSync(path, `${path}.old`);
    }
    // it names repositories, and the folders they are in
    writeFileSync(path, "", { flag: "a", mode: 0o600 });
  } catch {
    // as above
  }
};

const write = (level: string, values: unknown[]): void => {
  const text = values
    .map((value) => (typeof value === "string" ? value : inspect(value)))
    .join(" ");
  writeToLog(`${new Date().toISOString()} ${level} ${text}\n`);
};

/** As electron-updater expects its logger. */
export const log = {
  info: (...values: unknown[]): void => {
    write("info", values);
  },
  warn: (...values: unknown[]): void => {
    write("warn", values);
  },
  error: (...values: unknown[]): void => {
    write("error", values);
  },
};
