/** Publishes the files sorted by `prepare.ts`, or prints how with `--dry-run`. */
import { parseArgs } from "node:util";
import { formatGhCall, runGh } from "./gh.ts";
import type { Gh } from "./gh.ts";
import { publishDesktop } from "./publishDesktop.ts";
import { simulateGh } from "./simulateGh.ts";
import { parseReleaseTag } from "./version.ts";

const { values } = parseArgs({
  options: {
    directory: { type: "string" },
    repository: { type: "string" },
    tag: { type: "string" },
    commit: { type: "string" },
    force: { type: "string", default: "false" },
    "dry-run": { type: "boolean", default: false },
  },
});
const { directory, repository, tag, commit } = values;
if (!directory || !repository || !tag || !commit) {
  throw new Error("--directory, --repository, --tag and --commit are required");
}

const gh = values["dry-run"] ? simulateGh(runGh).gh : runGh;
const loggedGh: Gh = (args) => {
  console.log(formatGhCall(args));
  return gh(args);
};

const version = parseReleaseTag(tag);
const result = await publishDesktop({
  gh: loggedGh,
  repository,
  version,
  commit,
  directory,
  force: values.force === "true",
});
console.log(
  result === "published"
    ? `Desktop ${version} is published${values["dry-run"] ? " (dry run)" : ""}`
    : `Desktop ${version} was already published`,
);
