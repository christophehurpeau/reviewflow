import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * `lsof` and `ps` exit 1 with a partial listing when some processes cannot be
 * read or have ended, which is still an answer.
 */
export const runForAnswer = async (
  command: string,
  args: string[],
): Promise<string | null> =>
  execFileAsync(command, args, {
    timeout: 10_000,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  }).then(
    ({ stdout }) => stdout,
    (error: unknown) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "stdout" in error &&
        typeof error.stdout === "string" &&
        error.stdout !== ""
      ) {
        return error.stdout;
      }
      return null;
    },
  );

export interface ProcessRow {
  parentPid: number;
  elapsedSeconds: number;
  /** a full path on macOS, the name alone on linux */
  executable: string;
}

/** `pid ppid etime comm`, etime being `[[dd-]hh:]mm:ss` */
const processRowPattern =
  /^\s*(\d+)\s+(\d+)\s+(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+) +(\S.*)$/;

/** Parses `ps -A -o pid=,ppid=,etime=,comm=`. */
export const parseProcessTable = (stdout: string): Map<number, ProcessRow> => {
  const table = new Map<number, ProcessRow>();
  for (const line of stdout.split("\n")) {
    const match = processRowPattern.exec(line);
    if (match === null) continue;
    const days = Number(match[3] ?? 0);
    const hours = Number(match[4] ?? 0);
    const minutes = Number(match[5]);
    const seconds = Number(match[6]);
    table.set(Number(match[1]), {
      parentPid: Number(match[2]),
      elapsedSeconds: ((days * 24 + hours) * 60 + minutes) * 60 + seconds,
      executable: (match[7] ?? "").trim(),
    });
  }
  return table;
};

export const readProcessTable = async (): Promise<Map<
  number,
  ProcessRow
> | null> => {
  const stdout = await runForAnswer("ps", [
    "-A",
    "-o",
    "pid=,ppid=,etime=,comm=",
  ]);
  return stdout === null ? null : parseProcessTable(stdout);
};
