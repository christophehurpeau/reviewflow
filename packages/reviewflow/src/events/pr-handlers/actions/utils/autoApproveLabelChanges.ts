import { matchesGlob } from "node:path";
import { isDeepStrictEqual } from "node:util";

export const DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES = [
  "**/package.json",
  "**/pnpm-lock.yaml",
  "**/yarn.lock",
  "**/package-lock.json",
  "**/npm-shrinkwrap.json",
  "**/bun.lock",
  "**/bun.lockb",
];

/** GitHub signs with this committer the commits a GitHub App creates through its api, as renovate does */
const GITHUB_WEB_FLOW_LOGIN = "web-flow";

const RUNTIME_DEPENDENCY_FIELDS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;

export type PackageJson = Record<string, unknown>;

const formatNames = (names: string[]): string =>
  names.map((name) => `\`${name}\``).join(" or ");

export interface CommitToCheck {
  authorLogin: string | undefined;
  committerLogin: string | undefined;
  isVerified: boolean;
}

interface GetCommitsIneligibilityReasonParams {
  commits: CommitToCheck[];
  authors: string[];
  isThisBotLogin: (login: string) => boolean;
}

export const getCommitsIneligibilityReason = ({
  commits,
  authors,
  isThisBotLogin,
}: GetCommitsIneligibilityReasonParams): string | null => {
  for (const { authorLogin, committerLogin, isVerified } of commits) {
    if (
      !authorLogin ||
      (!authors.includes(authorLogin) && !isThisBotLogin(authorLogin))
    ) {
      return `a commit not authored by ${formatNames(authors)} was pushed`;
    }
    if (!isVerified || committerLogin !== GITHUB_WEB_FLOW_LOGIN) {
      return "a commit not signed by GitHub was pushed";
    }
  }
  return null;
};

export interface ChangedFile {
  filename: string;
  previousFilename?: string;
}

export const getFilesIneligibilityReason = (
  files: ChangedFile[],
  allowedFiles: string[],
): string | null => {
  for (const { filename, previousFilename } of files) {
    for (const path of [filename, previousFilename]) {
      if (
        path !== undefined &&
        !allowedFiles.some((pattern) => matchesGlob(path, pattern))
      ) {
        return `\`${path}\` is not among the files allowed to change`;
      }
    }
  }
  return null;
};

const asDependencies = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

export const collectRuntimeDependencyNames = (
  packageJsons: PackageJson[],
): Set<string> =>
  new Set(
    packageJsons.flatMap((packageJson) =>
      RUNTIME_DEPENDENCY_FIELDS.flatMap((field) =>
        Object.keys(asDependencies(packageJson[field])),
      ),
    ),
  );

/** `@types/node` types `node`, `@types/babel__core` types `@babel/core` */
export const getTypedPackageName = (name: string): string | undefined => {
  if (!name.startsWith("@types/")) return undefined;
  const typedName = name.slice("@types/".length);
  const [scope, scopedName] = typedName.split("__");
  return scopedName === undefined ? typedName : `@${scope}/${scopedName}`;
};

interface PlainVersion {
  major: number;
  minor: number;
}

/** only the ranges renovate writes when it bumps one: `1.2.3`, `^1.2.3`, `~1.2.3` */
const parsePlainVersionRange = (range: unknown): PlainVersion | null => {
  if (typeof range !== "string") return null;
  const match = /^[\^~]?(\d+)\.(\d+)\.\d+$/.exec(range);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]) };
};

const isWithinMajor = (from: PlainVersion, to: PlainVersion): boolean =>
  from.major === to.major && (from.major !== 0 || from.minor === to.minor);

interface GetPackageJsonIneligibilityReasonParams {
  path: string;
  base: PackageJson;
  head: PackageJson;
  runtimeDependencyNames: Set<string>;
}

const getDevDependencyIneligibilityReason = (
  name: string,
  from: unknown,
  to: unknown,
  { path, runtimeDependencyNames }: GetPackageJsonIneligibilityReasonParams,
): string | null => {
  if (from === undefined || to === undefined) {
    return `\`${path}\` adds or removes the devDependency \`${name}\``;
  }
  const fromVersion = parsePlainVersionRange(from);
  const toVersion = parsePlainVersionRange(to);
  if (!fromVersion || !toVersion) {
    return `\`${name}\` in \`${path}\` is not a plain version range`;
  }
  if (!isWithinMajor(fromVersion, toVersion)) {
    return `\`${name}\` in \`${path}\` moves to a new major`;
  }
  if (runtimeDependencyNames.has(name)) {
    return `\`${name}\` is also a runtime or peer dependency`;
  }
  const typedName = getTypedPackageName(name);
  if (typedName !== undefined && runtimeDependencyNames.has(typedName)) {
    return `\`${name}\` types \`${typedName}\`, a runtime or peer dependency`;
  }
  return null;
};

export const getPackageJsonIneligibilityReason = (
  params: GetPackageJsonIneligibilityReasonParams,
): string | null => {
  const { path, base, head } = params;
  const fields = new Set([...Object.keys(base), ...Object.keys(head)]);
  for (const field of fields) {
    if (
      field !== "devDependencies" &&
      !isDeepStrictEqual(base[field], head[field])
    ) {
      return `\`${path}\` changes \`${field}\``;
    }
  }

  const baseDevDependencies = asDependencies(base.devDependencies);
  const headDevDependencies = asDependencies(head.devDependencies);
  const names = new Set([
    ...Object.keys(baseDevDependencies),
    ...Object.keys(headDevDependencies),
  ]);
  for (const name of names) {
    const from = baseDevDependencies[name];
    const to = headDevDependencies[name];
    if (from === to) continue;
    const reason = getDevDependencyIneligibilityReason(name, from, to, params);
    if (reason) return reason;
  }
  return null;
};
