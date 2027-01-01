/** Checks the files of the builds and sorts them for `publish.ts`. */
import { parseArgs } from "node:util";
import { prepareFiles } from "./prepareFiles.ts";

const { values } = parseArgs({
  options: {
    artifacts: { type: "string" },
    output: { type: "string" },
    repository: { type: "string" },
    version: { type: "string" },
  },
});
const { artifacts, output, repository, version } = values;
if (!artifacts || !output || !repository || !version) {
  throw new Error(
    "--artifacts, --output, --repository and --version are required",
  );
}

await prepareFiles({
  artifactsDirectory: artifacts,
  outputDirectory: output,
  repository,
  version,
});
