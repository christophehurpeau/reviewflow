import { createHash } from "node:crypto";
import {
  createReadStream,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import {
  formatUpdateFeed,
  mergeUpdateFeeds,
  parseUpdateFeed,
} from "./updateFeed.ts";

/** What the download page links to, each one without the version in its name. */
export const installers = [
  "mac-arm64.dmg",
  "mac-x64.dmg",
  "windows-x64-setup.exe",
  "linux-x64.AppImage",
  "linux-x64.deb",
];

/** What the updater of each system looks for in its feed. */
const updateFeeds: Record<string, string[]> = {
  "latest.yml": ["windows-x64-setup.exe"],
  "latest-mac.yml": ["mac-arm64.zip", "mac-x64.zip"],
  "latest-linux.yml": ["linux-x64.AppImage", "linux-x64.deb"],
};

const requiredFiles = [
  ...installers,
  "mac-arm64.zip",
  "mac-x64.zip",
  // what differential updates compare. An AppImage holds its own.
  "mac-arm64.zip.blockmap",
  "mac-x64.zip.blockmap",
  "windows-x64-setup.exe.blockmap",
];
const optionalFiles = ["mac-arm64.dmg.blockmap", "mac-x64.dmg.blockmap"];

export const hashFile = async (
  path: string,
  algorithm: "sha256" | "sha512",
  encoding: "base64" | "hex",
): Promise<string> => {
  const hash = createHash(algorithm);
  await pipeline(createReadStream(path), hash);
  return hash.digest(encoding);
};

const listFiles = (directory: string): string[] =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

/**
 * Sorts the files of the builds, found anywhere in `artifactsDirectory`, by
 * where they are published: `versioned` on the release vX.Y.Z, `stable` then
 * `feeds` on the release `desktop`.
 */
export const prepareFiles = async ({
  artifactsDirectory,
  outputDirectory,
  repository,
  version,
}: {
  artifactsDirectory: string;
  outputDirectory: string;
  repository: string;
  version: string;
}): Promise<void> => {
  const artifacts = listFiles(artifactsDirectory);
  const findArtifact = (name: string): string | undefined => {
    const paths = artifacts.filter((path) => basename(path) === name);
    if (paths.length > 1) throw new Error(`Several files named ${name}`);
    return paths[0];
  };
  const versionedName = (suffix: string): string =>
    `reviewflow-${version}-${suffix}`;

  const missing = requiredFiles
    .map((suffix) => versionedName(suffix))
    .filter((name) => !findArtifact(name));
  if (missing.length > 0) {
    throw new Error(`Missing in the builds: ${missing.join(", ")}`);
  }

  const readFeed = async (
    feedName: string,
    suffixes: string[],
  ): Promise<string> => {
    const feed = mergeUpdateFeeds(
      artifacts
        .filter((path) => basename(path) === feedName)
        .map((path) => parseUpdateFeed(readFileSync(path, "utf8"))),
    );
    if (feed.version !== version) {
      throw new Error(`${feedName} is of ${feed.version}, not ${version}`);
    }
    for (const name of suffixes.map((suffix) => versionedName(suffix))) {
      if (!feed.files.some((file) => file.url === name)) {
        throw new Error(`${name} is not in ${feedName}`);
      }
    }
    for (const { url, sha512, size } of feed.files) {
      const path = findArtifact(url);
      if (
        !path ||
        statSync(path).size !== size ||
        (await hashFile(path, "sha512", "base64")) !== sha512
      ) {
        throw new Error(`${feedName} does not describe the ${url} built`);
      }
    }
    return formatUpdateFeed({
      ...feed,
      files: feed.files.map((file) => ({
        ...file,
        url: `https://github.com/${repository}/releases/download/v${version}/${file.url}`,
      })),
    });
  };

  const feeds: [name: string, content: string][] = [];
  for (const [feedName, suffixes] of Object.entries(updateFeeds)) {
    feeds.push([feedName, await readFeed(feedName, suffixes)]);
  }

  rmSync(outputDirectory, { recursive: true, force: true });
  const [versionedDirectory, stableDirectory, feedsDirectory] = [
    "versioned",
    "stable",
    "feeds",
  ].map((name) => {
    const directory = join(outputDirectory, name);
    mkdirSync(directory, { recursive: true });
    return directory;
  }) as [string, string, string];

  for (const suffix of [...requiredFiles, ...optionalFiles]) {
    const path = findArtifact(versionedName(suffix));
    if (path) linkSync(path, join(versionedDirectory, basename(path)));
  }
  const checksums: string[] = [];
  for (const suffix of installers) {
    const stableName = `reviewflow-${suffix}`;
    const path = join(stableDirectory, stableName);
    linkSync(join(versionedDirectory, versionedName(suffix)), path);
    checksums.push(`${await hashFile(path, "sha256", "hex")}  ${stableName}\n`);
  }
  writeFileSync(join(stableDirectory, "SHA256SUMS"), checksums.join(""));
  for (const [feedName, content] of feeds) {
    writeFileSync(join(feedsDirectory, feedName), content);
  }
};
