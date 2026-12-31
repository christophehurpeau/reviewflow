import type { BigIntStats } from "node:fs";
import { lstat } from "node:fs/promises";

const stampOf = (stats: BigIntStats | null): string | null => {
  if (stats === null) return "missing";
  if (stats.isDirectory()) return null;
  return [stats.ino, stats.size, stats.mtimeNs, stats.ctimeNs].join(":");
};

const readStats = (path: string): Promise<BigIntStats | null> =>
  lstat(path, { bigint: true }).catch(() => null);

/**
 * What git's own index compares to tell a file was written, without reading it.
 * `missing` for a deleted one; null for a directory.
 */
export const readFileStamp = async (path: string): Promise<string | null> =>
  stampOf(await readStats(path));

/** `readFileStamp`, null as well for a file written since `since` (epoch ms): what was read of it may be older. */
export const readSettledFileStamp = async (
  path: string,
  since: number,
): Promise<string | null> => {
  const stats = await readStats(path);
  return stats !== null && stats.ctimeMs >= BigInt(since)
    ? null
    : stampOf(stats);
};
