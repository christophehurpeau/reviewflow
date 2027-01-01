const versionPattern = /^\d+\.\d+\.\d+$/;
const desktopTitlePattern = /^Desktop (\d+\.\d+\.\d+)$/;

export const parseReleaseTag = (tag: string): string => {
  const version = tag.slice(1);
  if (!tag.startsWith("v") || !versionPattern.test(version)) {
    throw new Error(`Not the tag of a release, vX.Y.Z: ${JSON.stringify(tag)}`);
  }
  return version;
};

export const compareVersions = (a: string, b: string): number =>
  a.localeCompare(b, "en", { numeric: true });

export const formatDesktopTitle = (version: string): string =>
  `Desktop ${version}`;

export const parseDesktopTitle = (title: string): string | null =>
  desktopTitlePattern.exec(title)?.[1] ?? null;

export const assertNotOlder = (
  version: string,
  publishedVersion: string | null,
): void => {
  if (publishedVersion && compareVersions(version, publishedVersion) < 0) {
    throw new Error(
      `${version} is older than ${publishedVersion}, already published: release a newer version instead`,
    );
  }
};
