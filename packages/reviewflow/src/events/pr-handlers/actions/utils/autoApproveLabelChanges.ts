import { matchesGlob } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { UserRef } from "@reviewflow/modules";
import { runWithTimeout } from "../../../../utils/runWithTimeout.ts";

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

export const formatNames = (names: string[]): string =>
  names.map((name) => `\`${name}\``).join(" or ");

interface PullRequestBase {
  ref: string;
  repo: { default_branch: string };
}

/**
 * The status this bot sets is read by GitHub for the commit, whatever branch
 * the pull request targets: a head checked against another base would keep it
 * once retargeted, with the commits of that base this bot merged into it.
 */
export const isTargetingDefaultBranch = (base: PullRequestBase): boolean =>
  base.ref === base.repo.default_branch;

export interface CommitToCheck {
  /** the account GitHub links to the commit, matched against the authors by id */
  authorId: number | undefined;
  authorLogin: string | undefined;
  committerLogin: string | undefined;
  isVerified: boolean;
  isMerge: boolean;
}

interface GetCommitsIneligibilityReasonParams {
  commits: CommitToCheck[];
  authors: UserRef[];
  isThisBotLogin: (login: string) => boolean;
}

export const getCommitsIneligibilityReason = ({
  commits,
  authors,
  isThisBotLogin,
}: GetCommitsIneligibilityReasonParams): string | null => {
  const authorNames = formatNames(authors.map(({ login }) => login));
  const isAuthorsCommit = ({ authorId }: CommitToCheck): boolean =>
    authorId !== undefined && authors.some(({ id }) => id === authorId);
  for (const commit of commits) {
    const { authorLogin, committerLogin, isVerified, isMerge } = commit;
    const isAuthors = isAuthorsCommit(commit);
    if (!isAuthors && (!authorLogin || !isThisBotLogin(authorLogin))) {
      return `a commit not authored by ${authorNames} was pushed`;
    }
    if (!isVerified || committerLogin !== GITHUB_WEB_FLOW_LOGIN) {
      return "a commit not signed by GitHub was pushed";
    }
    // a merge made through the api has no content of its own, unlike any
    // other commit that would bear the name of this bot
    if (!isAuthors && !isMerge) {
      return "a commit of this bot that is not a merge was pushed";
    }
  }
  // the squash merge of another of their pull requests, brought in by a merge
  // of this bot, is theirs and signed by GitHub too
  const authorsCommits = commits.filter(isAuthorsCommit);
  if (authorsCommits.length > 1) {
    return `more than one commit authored by ${authorNames} was pushed`;
  }
  return null;
};

export interface Pusher {
  id: number;
  login: string;
  type: string | undefined;
}

export interface HeadRefActivity {
  activityType: string;
  actor: Pusher | null;
  after: string;
}

interface GetHeadRefActivitiesIneligibilityReasonParams {
  /** newest first, as GitHub lists them */
  activities: HeadRefActivity[];
  headSha: string;
  isAllowedPusher: (pusher: Pusher) => boolean;
  /** completes "the branch was pushed by someone other than" */
  allowedPushers: string;
}

/** they replace what the branch held, instead of adding to it */
const BRANCH_RESET_ACTIVITY_TYPES = new Set(["branch_creation", "force_push"]);

/**
 * The author GitHub links to a commit comes from the email written in it, which
 * whoever creates the commit chooses, and a commit signed by GitHub is also
 * what the squash merge of a pull request gives, whatever was pushed on it.
 * Who pushed to the branch since it was last reset is what GitHub
 * authenticated, and what ties its head to the allowed pushers.
 */
export const getHeadRefActivitiesIneligibilityReason = ({
  activities,
  headSha,
  isAllowedPusher,
  allowedPushers,
}: GetHeadRefActivitiesIneligibilityReasonParams): string | null => {
  if (activities[0]?.after !== headSha) {
    return "the pushes to the branch could not be matched to its head";
  }
  const lastResetIndex = activities.findIndex(({ activityType }) =>
    BRANCH_RESET_ACTIVITY_TYPES.has(activityType),
  );
  if (lastResetIndex === -1) {
    return "too many pushes to the branch to check them";
  }
  const isPushedBySomeoneElse = activities
    .slice(0, lastResetIndex + 1)
    .some(({ actor }) => !actor || !isAllowedPusher(actor));
  return isPushedBySomeoneElse
    ? `the branch was pushed by someone other than ${allowedPushers}`
    : null;
};

export interface ChangedFile {
  filename: string;
  previousFilename?: string;
}

const findNotAllowedPath = (
  files: ChangedFile[],
  allowedFiles: string[],
): string | undefined => {
  for (const { filename, previousFilename } of files) {
    for (const path of [filename, previousFilename]) {
      if (
        path !== undefined &&
        !allowedFiles.some((pattern) => matchesGlob(path, pattern))
      ) {
        return path;
      }
    }
  }
  return undefined;
};

const MATCH_FILES_TIMEOUT_MS = 500;

/** a glob of the account's options can backtrack or expand without end */
export const getFilesIneligibilityReason = (
  files: ChangedFile[],
  allowedFiles: string[],
): string | null => {
  const result = runWithTimeout(
    () => findNotAllowedPath(files, allowedFiles),
    MATCH_FILES_TIMEOUT_MS,
  );
  if (result.timedOut) {
    return "the patterns of the files allowed to change take too long to match";
  }
  return result.value === undefined
    ? null
    : `\`${result.value}\` is not among the files allowed to change`;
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
