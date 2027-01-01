/**
 * The server and its analysis worker, each in one file, from the builds of
 * `app` and `sdk`. `oxc-parser` stays beside them: it loads a native binding.
 */
import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { findParserPackage } from "./parserPackage.ts";

const root = path.join(import.meta.dirname, "..");

rmSync(path.join(root, "build"), { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: {
    entry: "src/server/entry.ts",
    analysisWorker: "src/server/analysisWorker.ts",
  },
  outdir: "build/server",
  outExtension: { ".js": ".mjs" },
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node24",
  external: ["oxc-parser"],
  logLevel: "warning",
});
// for the app run from its sources: the packaged one has its own copy
const modules = path.join(root, "build/node_modules");
mkdirSync(modules, { recursive: true });
symlinkSync(findParserPackage(), path.join(modules, "oxc-parser"), "junction");
