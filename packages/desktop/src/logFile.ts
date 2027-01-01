import {
  appendFileSync,
  mkdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

export interface LogFile {
  /** Never throws: a full disk does not stop the app. */
  write: (text: string) => void;
}

/** The file before this one is kept as `.old`, once it is too big. */
export const openLogFile = (path: string, maxSize: number): LogFile => {
  let size = 0;

  const create = (): void => {
    // it names repositories, and the folders they are in
    writeFileSync(path, "", { flag: "a", mode: 0o600 });
  };
  const rotateWhenFull = (): void => {
    if (size < maxSize) return;
    renameSync(path, `${path}.old`);
    size = 0;
    create();
  };

  try {
    mkdirSync(dirname(path), { recursive: true });
    create();
    ({ size } = statSync(path));
  } catch {
    // nowhere to tell it
  }
  return {
    write: (text) => {
      try {
        rotateWhenFull();
      } catch {
        // it goes on in the same file, and tries again with the next line
      }
      try {
        appendFileSync(path, text);
        size += Buffer.byteLength(text);
      } catch {
        // nowhere to tell it
      }
    },
  };
};
