import { join } from "node:path";
import { app } from "electron";
import type { LogFile } from "./logFile.ts";
import { openLogFile } from "./logFile.ts";
import { describeLogged } from "./logText.ts";

const maxSize = 5 * 1_048_576;
let file: LogFile | null = null;

export const logPath = (): string =>
  join(app.getPath("logs"), "reviewflow.log");

export const openLog = (): void => {
  file = openLogFile(logPath(), maxSize);
};

export const writeToLog = (text: string): void => {
  if (!app.isPackaged) process.stderr.write(text);
  file?.write(text);
};

const write = (level: string, values: unknown[]): void => {
  writeToLog(
    `${new Date().toISOString()} ${level} ${describeLogged(values)}\n`,
  );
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
