import { describe, expect, test } from "vitest";
import {
  DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES,
  collectRuntimeDependencyNames,
  getCommitsIneligibilityReason,
  getFilesIneligibilityReason,
  getHeadRefActivitiesIneligibilityReason,
  getPackageJsonIneligibilityReason,
  getTypedPackageName,
} from "./autoApproveLabelChanges.ts";

describe("getTypedPackageName", () => {
  test.each([
    ["@types/node", "node"],
    ["@types/babel__core", "@babel/core"],
    ["vitest", undefined],
  ])("%s types %s", (name, typedName) => {
    expect(getTypedPackageName(name)).toBe(typedName);
  });
});

describe("getFilesIneligibilityReason", () => {
  test("accepts package.json files and lockfiles by default", () => {
    expect(
      getFilesIneligibilityReason(
        [
          { filename: "package.json" },
          { filename: "packages/core/package.json" },
          { filename: "pnpm-lock.yaml" },
        ],
        DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES,
      ),
    ).toBe(null);
  });

  test("refuses a file renamed from outside the allowed ones", () => {
    expect(
      getFilesIneligibilityReason(
        [{ filename: "package.json", previousFilename: "scripts/x.json" }],
        DEFAULT_AUTO_APPROVE_LABEL_ALLOWED_FILES,
      ),
    ).toBe("`scripts/x.json` is not among the files allowed to change");
  });

  test.each([
    ["backtracks", "a".repeat(200), `${"*a".repeat(10)}*b`],
    ["expands", "x", "{a,b}".repeat(25)],
  ])("gives up on a pattern that %s without end", (_, filename, pattern) => {
    expect(getFilesIneligibilityReason([{ filename }], [pattern])).toBe(
      "the patterns of the files allowed to change take too long to match",
    );
  });
});

describe("getCommitsIneligibilityReason", () => {
  const renovate = { id: 2, login: "renovate[bot]" };
  const signedCommit = (
    author: { id: number; login: string },
    isMerge = false,
  ) => ({
    authorId: author.id,
    authorLogin: author.login,
    committerLogin: "web-flow",
    isVerified: true,
    isMerge,
  });
  const thisBot = { id: 1, login: "reviewflow[bot]" };
  const renovateCommit = signedCommit(renovate);
  const botMerge = signedCommit(thisBot, true);

  const check = (commits: ReturnType<typeof signedCommit>[]) =>
    getCommitsIneligibilityReason({
      commits,
      authors: [renovate],
      isThisBotLogin: (login) => login === "reviewflow[bot]",
    });

  test("accepts the commit of renovate and the merges of this bot", () => {
    expect(check([renovateCommit, botMerge, botMerge])).toBe(null);
  });

  test("refuses a second commit of renovate, brought in by a merge of this bot", () => {
    expect(check([renovateCommit, renovateCommit, botMerge])).toBe(
      "more than one commit authored by `renovate[bot]` was pushed",
    );
  });

  test("refuses a commit bearing the name of this bot that is not a merge", () => {
    expect(check([renovateCommit, signedCommit(thisBot)])).toBe(
      "a commit of this bot that is not a merge was pushed",
    );
  });

  test("refuses a commit of an account that took the login of renovate", () => {
    expect(check([signedCommit({ id: 99, login: "renovate[bot]" })])).toBe(
      "a commit not authored by `renovate[bot]` was pushed",
    );
  });

  test("accepts the commit of renovate under a login it was renamed to", () => {
    expect(check([signedCommit({ id: 2, login: "renamed[bot]" })])).toBe(null);
  });
});

describe("getHeadRefActivitiesIneligibilityReason", () => {
  type Activity = [type: string, actor?: string, after?: string];

  const check = (activities: Activity[]) =>
    getHeadRefActivitiesIneligibilityReason({
      activities: activities.map(([activityType, actorLogin, after]) => ({
        activityType,
        actor: actorLogin ? { id: 1, login: actorLogin, type: "Bot" } : null,
        after: after ?? "previous",
      })),
      headSha: "head",
      isAllowedPusher: ({ login }) =>
        login === "renovate[bot]" || login === "reviewflow[bot]",
      allowedPushers: "`renovate[bot]`",
    });

  test.each<{ name: string; activities: Activity[] }>([
    {
      name: "a branch renovate created",
      activities: [["branch_creation", "renovate[bot]", "head"]],
    },
    {
      name: "a branch this bot updated after renovate force-pushed it",
      activities: [
        ["push", "reviewflow[bot]", "head"],
        ["force_push", "renovate[bot]"],
      ],
    },
    {
      name: "a branch renovate force-pushed after someone pushed to it",
      activities: [
        ["force_push", "renovate[bot]", "head"],
        ["push", "human"],
        ["branch_creation", "renovate[bot]"],
      ],
    },
  ])("accepts $name", ({ activities }) => {
    expect(check(activities)).toBe(null);
  });

  test.each<{ name: string; activities: Activity[]; reason: string }>([
    {
      name: "a head someone else force-pushed",
      activities: [
        ["force_push", "human", "head"],
        ["branch_creation", "renovate[bot]"],
      ],
      reason: "the branch was pushed by someone other than `renovate[bot]`",
    },
    {
      name: "a branch someone pushed to before this bot updated it",
      activities: [
        ["push", "reviewflow[bot]", "head"],
        ["push", "human"],
        ["branch_creation", "renovate[bot]"],
      ],
      reason: "the branch was pushed by someone other than `renovate[bot]`",
    },
    {
      name: "a push without an actor",
      activities: [
        ["push", undefined, "head"],
        ["branch_creation", "renovate[bot]"],
      ],
      reason: "the branch was pushed by someone other than `renovate[bot]`",
    },
    {
      name: "a head the last push does not lead to",
      activities: [["branch_creation", "renovate[bot]", "another-head"]],
      reason: "the pushes to the branch could not be matched to its head",
    },
    {
      name: "a branch without any activity",
      activities: [],
      reason: "the pushes to the branch could not be matched to its head",
    },
    {
      name: "pushes that do not go back to the last reset of the branch",
      activities: [
        ["push", "reviewflow[bot]", "head"],
        ["push", "reviewflow[bot]"],
      ],
      reason: "too many pushes to the branch to check them",
    },
  ])("refuses $name", ({ activities, reason }) => {
    expect(check(activities)).toBe(reason);
  });
});

describe("getPackageJsonIneligibilityReason", () => {
  const check = (
    from: string | undefined,
    to: string | undefined,
    runtimeDependencyNames: string[] = [],
    name = "tool",
  ) =>
    getPackageJsonIneligibilityReason({
      path: "package.json",
      base: { devDependencies: from === undefined ? {} : { [name]: from } },
      head: { devDependencies: to === undefined ? {} : { [name]: to } },
      runtimeDependencyNames: new Set(runtimeDependencyNames),
    });

  test.each([
    ["^1.2.3", "^1.3.0"],
    ["1.2.3", "1.2.4"],
    ["~0.4.1", "~0.4.2"],
  ])("accepts %s to %s", (from, to) => {
    expect(check(from, to)).toBe(null);
  });

  test.each([
    ["^1.2.3", "^2.0.0", "`tool` in `package.json` moves to a new major"],
    ["^0.4.1", "^0.5.0", "`tool` in `package.json` moves to a new major"],
    [
      "^1.2.3",
      "^1.3.0-beta.1",
      "`tool` in `package.json` is not a plain version range",
    ],
    [
      "^1.2.3",
      ">=1.3.0",
      "`tool` in `package.json` is not a plain version range",
    ],
    [
      undefined,
      "^1.0.0",
      "`package.json` adds or removes the devDependency `tool`",
    ],
  ])("refuses %s to %s", (from, to, reason) => {
    expect(check(from, to)).toBe(reason);
  });

  test("refuses the @types package of a runtime dependency", () => {
    expect(
      check("^1.0.0", "^1.1.0", ["@babel/core"], "@types/babel__core"),
    ).toBe(
      "`@types/babel__core` types `@babel/core`, a runtime or peer dependency",
    );
  });

  test("refuses a change outside devDependencies", () => {
    expect(
      getPackageJsonIneligibilityReason({
        path: "packages/a/package.json",
        base: { engines: { node: ">=24" } },
        head: { engines: { node: ">=26" } },
        runtimeDependencyNames: new Set(),
      }),
    ).toBe("`packages/a/package.json` changes `engines`");
  });
});

describe("collectRuntimeDependencyNames", () => {
  test("collects dependencies, peer and optional dependencies of every package.json", () => {
    expect(
      collectRuntimeDependencyNames([
        { dependencies: { a: "1" }, devDependencies: { dev: "1" } },
        { peerDependencies: { b: "1" }, optionalDependencies: { c: "1" } },
      ]),
    ).toEqual(new Set(["a", "b", "c"]));
  });
});
