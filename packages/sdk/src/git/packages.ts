import { existsSync } from "node:fs";
import { join } from "node:path";
import type { IsPackage } from "../diff/groupDiffPaths.ts";
import { manifestNames, packagesInListing } from "../diff/groupDiffPaths.ts";
import { git } from "./run.ts";

/** Every file at `sha`. The commit must be in the checkout. */
export const listTree = async (
  checkout: string,
  sha: string,
): Promise<string[]> => {
  const listing = await git(
    checkout,
    ["ls-tree", "-r", "--name-only", "-z", sha],
    {
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  return listing.split("\0").filter((path) => path !== "");
};

/** The directories holding a manifest at `sha`, from one `git ls-tree`. */
export const packagesAtTree = async (
  checkout: string,
  sha: string,
): Promise<IsPackage> => packagesInListing(await listTree(checkout, sha));

/** For a caller whose files are in a working tree, uncommitted ones included. */
export const packagesOnDisk = (worktree: string): IsPackage => {
  const known = new Map<string, boolean>();
  return (directory) => {
    const cached = known.get(directory);
    if (cached !== undefined) return cached;
    const found = manifestNames.some((manifest) =>
      existsSync(join(worktree, directory, manifest)),
    );
    known.set(directory, found);
    return found;
  };
};
