import { win32 } from "node:path";
import { platform } from "node:process";

/**
 * git answers absolute paths with `/` on Windows, where node and the user write
 * `\`: the paths compared and shown are node's.
 */
export const toNativePath = (
  path: string,
  system: NodeJS.Platform = platform,
): string => (system === "win32" ? win32.normalize(path) : path);
