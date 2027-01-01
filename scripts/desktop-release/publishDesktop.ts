import { join } from "node:path";
import type { Gh } from "./gh.ts";
import { readOptionalJson } from "./gh.ts";
import {
  desktopTag,
  readPublishedVersion,
  readRelease,
  replaceAssets,
} from "./releases.ts";
import type { Release } from "./releases.ts";
import { assertNotOlder, formatDesktopTitle } from "./version.ts";

const desktopNotes =
  "The latest files of the desktop app, replaced when a new version of it is published. The app looks for its updates here: this prerelease and its tag must stay.";

const createDesktopRelease = async (
  gh: Gh,
  repository: string,
  commit: string,
): Promise<Release> => {
  // The tag first, on its own: a release created with a target keeps it, and
  // GITHUB_TOKEN may not edit a release whose target has other workflows than
  // the default branch, which happens as soon as one of them changes.
  const tagRef = await readOptionalJson(
    gh,
    `repos/${repository}/git/ref/tags/${desktopTag}`,
  );
  if (!tagRef) {
    await gh([
      "api",
      "--method",
      "POST",
      `repos/${repository}/git/refs`,
      "-f",
      `ref=refs/tags/${desktopTag}`,
      "-f",
      `sha=${commit}`,
    ]);
  }
  await gh([
    "release",
    "create",
    desktopTag,
    "--verify-tag",
    "--prerelease",
    "--latest=false",
    "--title",
    "Desktop",
    "--notes",
    desktopNotes,
    "--repo",
    repository,
  ]);
  const release = await readRelease(gh, repository, desktopTag);
  if (!release) throw new Error(`The release ${desktopTag} was not created`);
  return release;
};

/**
 * Publishes the files sorted by `prepareFiles`. Nothing refers to a file which
 * is not there yet: the versioned files come first, the update feeds after
 * everything they name, and the title, which says the version is published,
 * last. Running it again completes an interrupted publication.
 */
export const publishDesktop = async ({
  gh,
  repository,
  version,
  commit,
  directory,
  force,
  retryDelay,
}: {
  gh: Gh;
  repository: string;
  version: string;
  commit: string;
  directory: string;
  force: boolean;
  retryDelay?: number;
}): Promise<"alreadyPublished" | "published"> => {
  const existingRelease = await readRelease(gh, repository, desktopTag);
  // read again: an old run can be restarted after a newer one has published
  const publishedVersion = readPublishedVersion(existingRelease);
  assertNotOlder(version, publishedVersion);
  if (version === publishedVersion && !force) return "alreadyPublished";

  const replace = (tag: string, name: string): Promise<void> =>
    replaceAssets({
      gh,
      repository,
      tag,
      directory: join(directory, name),
      retryDelay,
    });

  await replace(`v${version}`, "versioned");
  const release =
    existingRelease ?? (await createDesktopRelease(gh, repository, commit));
  await replace(desktopTag, "stable");
  await replace(desktopTag, "feeds");
  await gh([
    "api",
    "--method",
    "PATCH",
    `repos/${repository}/releases/${release.id}`,
    "-f",
    `name=${formatDesktopTitle(version)}`,
    "-F",
    "prerelease=true",
  ]);
  return "published";
};
