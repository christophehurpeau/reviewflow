import { assertNotOlder } from "./version.ts";

export const desktopPaths = ["desktop", "app", "app-expo", "sdk", "ui"].map(
  (name) => `packages/${name}`,
);

// they bump the version of every package
const isReleaseCommit = (subject: string): boolean =>
  subject.startsWith("chore: release ");

export interface BuildDecision {
  build: boolean;
  reason: string;
}

export const decideBuild = ({
  version,
  publishedVersion,
  force,
  readCommitSubjects,
}: {
  version: string;
  publishedVersion: string | null;
  force: boolean;
  /** Subjects of the commits touching `desktopPaths` since that version. */
  readCommitSubjects: (sinceVersion: string) => string[];
}): BuildDecision => {
  assertNotOlder(version, publishedVersion);
  if (force) return { build: true, reason: "forced" };
  if (!publishedVersion) return { build: true, reason: "first publication" };
  if (version === publishedVersion) {
    return { build: false, reason: `${version} is already published` };
  }
  const changes = readCommitSubjects(publishedVersion).filter(
    (subject) => !isReleaseCommit(subject),
  );
  return changes.length === 0
    ? { build: false, reason: `no change of the app since ${publishedVersion}` }
    : {
        build: true,
        reason: `${changes.length} commits touch the app since ${publishedVersion}`,
      };
};
