import { git } from "./run.ts";

/**
 * The `owner/repo` a GitHub remote url names: `git@github.com:o/r(.git)`,
 * `ssh://git@github.com/o/r`, `https://github.com/o/r(.git)`, with or without
 * credentials, a trailing slash or a `www.`. Null for any other host: the
 * repository is read and written on github.com, where another host's
 * `owner/repo` would name a different repository or none.
 */
export const ownerRepoOfRemote = (url: string): string | null => {
  const match =
    /^(?:[\w+.-]+:\/\/)?(?:[^@/]+@)?(?:www\.)?github\.com[:/]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(
      url.trim(),
    );
  return match === null ? null : `${match[1]}/${match[2]}`;
};

export type OriginUrl = { url: string | null } | { failure: string };

/** `git remote get-url` exits 2 for a remote that does not exist */
const isMissingRemote = (error: unknown): boolean =>
  error instanceof Error &&
  typeof error.cause === "object" &&
  error.cause !== null &&
  "code" in error.cause &&
  error.cause.code === 2;

/**
 * The url of `origin` as git would fetch it, `url.<base>.insteadOf` applied
 * (`git remote get-url`, not the raw config value), null when there is no
 * `origin`. Any other failure is git's, reported rather than read as no remote.
 */
export const readOriginUrl = async (cwd: string): Promise<OriginUrl> => {
  try {
    const stdout = await git(cwd, ["remote", "get-url", "origin"]);
    return { url: stdout.trim() || null };
  } catch (error) {
    if (isMissingRemote(error)) return { url: null };
    return { failure: error instanceof Error ? error.message : String(error) };
  }
};
