import { closeSync, openSync, readSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Binary } from "./archs.ts";
import { headerSize, readArchs } from "./archs.ts";

export const readArchsOf = (file: string): string[] | null => {
  const descriptor = openSync(file, "r");
  try {
    const header = Buffer.alloc(headerSize);
    const length = readSync(descriptor, header, 0, headerSize, 0);
    return readArchs(header.subarray(0, length));
  } finally {
    closeSync(descriptor);
  }
};

/** All the compiled code of a packaged app. */
export const findBinaries = (directory: string): Binary[] =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .flatMap((entry) => {
      const file = path.join(entry.parentPath, entry.name);
      const archs = readArchsOf(file);
      return archs === null
        ? []
        : [
            {
              path: path.relative(directory, file).replaceAll("\\", "/"),
              archs,
            },
          ];
    });
