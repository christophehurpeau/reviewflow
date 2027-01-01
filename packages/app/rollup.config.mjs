import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import createRollupConfig from "@pob/rollup-esbuild/createRollupConfig.js";
import run from "@pob/rollup-esbuild/plugin-run.cjs";

const watch = process.env.ROLLUP_WATCH === "true";

const configs = createRollupConfig({
  cwd: dirname(fileURLToPath(import.meta.url)),
  outDirectory: "build",
});

// the plugin runs one entry: shared between the builds, it would run the last
if (watch) {
  configs
    .find(({ input }) => input.endsWith("index.ts"))
    .plugins.push(run({ execArgv: ["--enable-source-maps"] }));
}

export default configs;
