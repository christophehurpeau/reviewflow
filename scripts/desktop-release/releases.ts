import { linkSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { Gh } from "./gh.ts";
import { readOptionalJson } from "./gh.ts";
import { hashFile } from "./prepareFiles.ts";
import { parseDesktopTitle } from "./version.ts";

export const desktopTag = "desktop";

export interface Release {
  id: number;
  name: string;
}

export interface ReleaseAsset {
  id: number;
  name: string;
  state: string;
  digest: string | null;
}

export const readRelease = (
  gh: Gh,
  repository: string,
  tag: string,
): Promise<Release | null> =>
  readOptionalJson<Release>(gh, `repos/${repository}/releases/tags/${tag}`);

/** Its title is written once everything else is published. */
export const readPublishedVersion = (release: Release | null): string | null =>
  release && parseDesktopTitle(release.name);

const retry = async <T>(run: () => Promise<T>, delay: number): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt === 5) throw error;
      await sleep(delay);
    }
  }
};

/**
 * Publishes the files of a directory on a release. GitHub cannot replace an
 * asset: each file is uploaded under a temporary name and, once they all are,
 * takes the name of the old one, which is missing only between two calls. What
 * an interrupted run left is completed.
 */
export const replaceAssets = async ({
  gh,
  repository,
  tag,
  directory,
  retryDelay = 2000,
}: {
  gh: Gh;
  repository: string;
  tag: string;
  directory: string;
  retryDelay?: number;
}): Promise<void> => {
  const release = await readRelease(gh, repository, tag);
  if (!release) throw new Error(`No release ${tag}`);

  const files = await Promise.all(
    readdirSync(directory)
      .toSorted()
      .map(async (name) => ({
        name,
        temporaryName: `next-${name}`,
        digest: `sha256:${await hashFile(join(directory, name), "sha256", "hex")}`,
      })),
  );
  const listAssets = async (): Promise<ReleaseAsset[]> => {
    const pages = await gh([
      "api",
      "--paginate",
      "--slurp",
      `repos/${repository}/releases/${release.id}/assets?per_page=100`,
    ]);
    return (JSON.parse(pages) as ReleaseAsset[][]).flat();
  };
  const assetPath = (asset: ReleaseAsset): string =>
    `repos/${repository}/releases/assets/${asset.id}`;
  const deleteAsset = (asset: ReleaseAsset): Promise<string> =>
    gh(["api", "--method", "DELETE", assetPath(asset)]);
  const findUploaded = (
    assets: ReleaseAsset[],
    name: string,
    digest: string,
  ): ReleaseAsset | undefined =>
    assets.find(
      (asset) =>
        asset.name === name &&
        asset.state === "uploaded" &&
        asset.digest === digest,
    );

  const assets = await listAssets();
  const outdated = files.filter(
    ({ name, digest }) => !findUploaded(assets, name, digest),
  );
  const toUpload = outdated.filter(
    ({ temporaryName, digest }) => !findUploaded(assets, temporaryName, digest),
  );
  for (const file of files) {
    if (outdated.includes(file) && !toUpload.includes(file)) continue;
    const leftover = assets.find(({ name }) => name === file.temporaryName);
    if (leftover) await deleteAsset(leftover);
  }
  if (outdated.length === 0) return;

  if (toUpload.length > 0) {
    // next to the files: a hard link stays on one file system
    const uploadDirectory = mkdtempSync(
      join(dirname(directory), `${basename(directory)}-upload-`),
    );
    try {
      const paths = toUpload.map(({ name, temporaryName }) => {
        const path = join(uploadDirectory, temporaryName);
        linkSync(join(directory, name), path);
        return path;
      });
      await gh(["release", "upload", tag, ...paths, "--repo", repository]);
    } finally {
      rmSync(uploadDirectory, { recursive: true });
    }
  }

  const replacements = await retry(async () => {
    const assetsNow = await listAssets();
    return outdated.map(({ name, temporaryName, digest }) => {
      const uploaded = findUploaded(assetsNow, temporaryName, digest);
      if (!uploaded) {
        throw new Error(`${name} is not on the release ${tag} as it was sent`);
      }
      return {
        name,
        uploaded,
        replaced: assetsNow.find((asset) => asset.name === name),
      };
    });
  }, retryDelay);
  for (const { name, uploaded, replaced } of replacements) {
    if (replaced) await deleteAsset(replaced);
    await retry(
      () =>
        gh([
          "api",
          "--method",
          "PATCH",
          assetPath(uploaded),
          "-f",
          `name=${name}`,
        ]),
      retryDelay,
    );
  }
};
