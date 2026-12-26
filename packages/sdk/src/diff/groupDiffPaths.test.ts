import { describe, expect, it } from "vitest";
import { groupDiffPaths, noPackages } from "./groupDiffPaths.ts";

const paths = [
  ".claude/rules/a.md",
  "apps/resident/src/b.ts",
  "apps/resident/src/deep/c.ts",
  "README.md",
  "services/api/src/app/main.py",
];

const expected = [
  { name: ".claude", paths: [".claude/rules/a.md"] },
  {
    name: "apps/resident",
    paths: ["apps/resident/src/b.ts", "apps/resident/src/deep/c.ts"],
  },
  { name: "services/api", paths: ["services/api/src/app/main.py"] },
  { name: "", paths: ["README.md"] },
];

describe("groupDiffPaths", () => {
  /** The shape of a monorepo: a dotted root directory beside a workspace app. */
  it("groups by the nearest package, else the first directory, else the root, root last", () => {
    const manifests = new Set(["apps/resident", "services/api"]);

    expect(
      groupDiffPaths((directory) => manifests.has(directory), paths),
    ).toEqual(expected);
  });

  it("groups by first directory when no package is known", () => {
    expect(groupDiffPaths(noPackages, ["a/b/c.ts", "a/d.ts", "e.md"])).toEqual([
      { name: "a", paths: ["a/b/c.ts", "a/d.ts"] },
      { name: "", paths: ["e.md"] },
    ]);
  });
});
