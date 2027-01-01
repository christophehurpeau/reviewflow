import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "node:process";

const testIdentity = {
  name: "reviewflow test",
  email: "test@reviewflow.invalid",
};

export interface GitRepoFixture {
  /** the realpath, long names on Windows, so it matches what git reports back */
  path: string;
  git: (args: string[], cwd?: string) => string;
  /** `committedAt` pins the committer date, so ordering assertions are stable */
  commit: (cwd?: string, committedAt?: string) => void;
  remove: () => void;
}

export interface CreateGitRepoOptions {
  /** null leaves the repo without an `origin` remote */
  remote?: string | null;
  /** false leaves the repo without a commit */
  initialCommit?: boolean;
  branch?: string;
}

/** A directory held in memory: a null content is a directory. */
type DirectorySnapshot = [path: string, content: Buffer | null][];

const readSnapshot = (directory: string): DirectorySnapshot =>
  readdirSync(directory, { recursive: true, withFileTypes: true })
    .map((entry): DirectorySnapshot[number] => {
      const path = join(entry.parentPath, entry.name);
      return [
        path.slice(directory.length + 1),
        entry.isDirectory() ? null : readFileSync(path),
      ];
    })
    // a directory before what it contains
    .toSorted(([a], [b]) => (a < b ? -1 : 1));

const writeSnapshot = (
  directory: string,
  snapshot: DirectorySnapshot,
): void => {
  mkdirSync(directory, { recursive: true });
  for (const [path, content] of snapshot) {
    if (content === null) mkdirSync(join(directory, path));
    else writeFileSync(join(directory, path), content);
  }
};

const snapshots = new Map<string, DirectorySnapshot>();

/**
 * What `create` makes in an empty directory, run once per test file: the
 * processes git takes to create a repository cost more than most of the tests
 * reading it.
 */
const createFromSnapshot = (
  key: string,
  directory: string,
  create: () => void,
): void => {
  const snapshot = snapshots.get(key);
  if (snapshot === undefined) {
    create();
    snapshots.set(key, readSnapshot(directory));
  } else {
    writeSnapshot(directory, snapshot);
  }
};

/**
 * A throwaway repository shaped like a real one. Identity and signing
 * are set locally: a fixture commit must never depend on the operator's git
 * config or gpg agent, and an empty template keeps the sample hooks of whatever
 * git installation is on the machine out of it.
 */
export const createGitRepo = ({
  remote = "git@github.com:christophehurpeau/app.git",
  initialCommit = true,
  branch = "main",
}: CreateGitRepoOptions = {}): GitRepoFixture => {
  const root = realpathSync.native(
    mkdtempSync(join(tmpdir(), "reviewflow-git-")),
  );
  const path = join(root, "repo");
  const template = join(root, "empty-template");
  mkdirSync(path, { recursive: true });
  mkdirSync(template, { recursive: true });

  const git = (
    args: string[],
    cwd: string = path,
    extraEnv?: Record<string, string>,
  ): string =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      env: extraEnv === undefined ? env : { ...env, ...extraEnv },
    });

  // a repository nested in a worktree has a config of its own: the identity
  // and signing set above do not reach it
  const commit = (cwd: string = path, committedAt?: string): void => {
    git(
      [
        "-c",
        `user.name=${testIdentity.name}`,
        "-c",
        `user.email=${testIdentity.email}`,
        "-c",
        "commit.gpgsign=false",
        "commit",
        "--allow-empty",
        "--quiet",
        "-m",
        "chore: commit",
      ],
      cwd,
      committedAt === undefined
        ? undefined
        : { GIT_AUTHOR_DATE: committedAt, GIT_COMMITTER_DATE: committedAt },
    );
  };

  createFromSnapshot(`${branch} ${String(initialCommit)}`, path, () => {
    git([
      "init",
      "--quiet",
      `--initial-branch=${branch}`,
      `--template=${template}`,
    ]);
    git(["config", "user.name", testIdentity.name]);
    git(["config", "user.email", testIdentity.email]);
    git(["config", "commit.gpgsign", "false"]);
    // each commit would start another process to find nothing to collect
    git(["config", "maintenance.auto", "false"]);
    if (initialCommit) commit();
  });
  // what `git remote add` writes, without its process
  if (remote !== null) {
    appendFileSync(
      join(path, ".git/config"),
      `[remote "origin"]\n\turl = ${JSON.stringify(remote)}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`,
    );
  }

  return {
    path,
    git,
    commit,
    remove: () => {
      rmSync(root, { recursive: true, force: true });
    },
  };
};

export interface BareRemoteFixture {
  /** pass as `remote` to `createGitRepo`: fetch, pull and push stay local */
  path: string;
  /** someone else's commit landing on `branch`, which leaves a clone behind */
  pushFromElsewhere: (branch: string) => void;
  remove: () => void;
}

/** A local bare repository standing in for GitHub, so no test reaches the network. */
export const createBareRemote = (): BareRemoteFixture => {
  const root = realpathSync.native(
    mkdtempSync(join(tmpdir(), "reviewflow-remote-")),
  );
  const path = join(root, "remote.git");
  const elsewhere = join(root, "elsewhere");
  const template = join(root, "empty-template");
  mkdirSync(template, { recursive: true });

  const git = (args: string[], cwd: string = root): string =>
    execFileSync("git", args, { cwd, encoding: "utf8", env });

  createFromSnapshot("bare", path, () => {
    git([
      "init",
      "--quiet",
      "--bare",
      "--initial-branch=main",
      `--template=${template}`,
      path,
    ]);
  });

  return {
    path,
    pushFromElsewhere: (branch) => {
      git(["clone", "--quiet", `--template=${template}`, path, elsewhere]);
      git(["config", "user.name", "someone else"], elsewhere);
      git(["config", "user.email", "else@reviewflow.invalid"], elsewhere);
      git(["config", "commit.gpgsign", "false"], elsewhere);
      git(["checkout", "--quiet", branch], elsewhere);
      git(
        ["commit", "--allow-empty", "--quiet", "-m", "chore: elsewhere"],
        elsewhere,
      );
      git(["push", "--quiet", "origin", branch], elsewhere);
      rmSync(elsewhere, { recursive: true, force: true });
    },
    remove: () => {
      rmSync(root, { recursive: true, force: true });
    },
  };
};
