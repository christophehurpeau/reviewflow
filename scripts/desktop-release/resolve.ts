/**
 * Says whether a release needs new desktop files, as outputs of the step:
 * `build`, and the `version`, `tag` and `commit` to build.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { decideBuild, desktopPaths } from "./decideBuild.ts";
import { runGh } from "./gh.ts";
import { desktopTag, readPublishedVersion, readRelease } from "./releases.ts";
import { parseReleaseTag } from "./version.ts";

const { values } = parseArgs({
  options: {
    repository: { type: "string" },
    /** The latest release when empty. */
    tag: { type: "string", default: "" },
    force: { type: "string", default: "false" },
  },
});
const { repository } = values;
if (!repository) throw new Error("--repository is required");

const git = (...args: string[]): string =>
  execFileSync("git", args, { encoding: "utf8" }).trim();

const tag =
  values.tag ||
  (
    JSON.parse(await runGh(["api", `repos/${repository}/releases/latest`])) as {
      tag_name: string;
    }
  ).tag_name;
const version = parseReleaseTag(tag);
if (!(await readRelease(runGh, repository, tag))) {
  throw new Error(`No release ${tag}`);
}

const { build, reason } = decideBuild({
  version,
  publishedVersion: readPublishedVersion(
    await readRelease(runGh, repository, desktopTag),
  ),
  force: values.force === "true",
  readCommitSubjects: (sinceVersion) =>
    git("log", "--format=%s", `v${sinceVersion}..${tag}`, "--", ...desktopPaths)
      .split("\n")
      .filter(Boolean),
});

console.log(`${tag}: ${build ? "build" : "nothing to build"}, ${reason}`);
if (process.env.GITHUB_OUTPUT) {
  const outputs = {
    build,
    version,
    tag,
    commit: git("rev-parse", `refs/tags/${tag}^{commit}`),
  };
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    Object.entries(outputs)
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
}
