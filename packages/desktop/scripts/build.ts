/**
 * Packages the app for the system it runs on, in dist/. The server and the page
 * are built before it:
 * `pnpm -r --filter "@reviewflow/app..." --filter "@reviewflow/app-expo..." run build`
 *
 * It signs with the certificate in the variables of electron-builder
 * (`CSC_LINK`, `WIN_CSC_LINK`, `APPLE_API_KEY`...), and without one otherwise.
 * `--arch=arm64` packages a single arch.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";
import { findBinaries } from "./appBinaries.ts";
import { findArchProblems } from "./archs.ts";
import {
  builderArguments,
  withoutEmptySecrets,
  withoutSecrets,
} from "./builderArguments.ts";
import { findParserPackage } from "./parserPackage.ts";

const root = path.join(import.meta.dirname, "..");

const {
  values: { arch, system },
} = parseArgs({
  options: {
    arch: { type: "string" },
    /** for a check: an app is released from a build on its own system */
    system: { type: "string", default: process.platform },
  },
});

const environment = withoutEmptySecrets(process.env);
const { args, archs } = builderArguments(system, environment, arch);

const readVersion = (file: string): string =>
  (
    JSON.parse(readFileSync(path.join(root, file), "utf8")) as {
      version: string;
    }
  ).version;
if (readVersion("package.json") !== readVersion("../../package.json")) {
  throw new Error(
    "The version of packages/desktop is not the one of the repository",
  );
}

if (!existsSync(path.join(root, "../app-expo/dist/index.html"))) {
  throw new Error(
    "The page is not built: run pnpm --filter @reviewflow/app-expo run build",
  );
}
// electron-builder only warns of a missing folder
const bindingOf: Record<string, string> = {
  darwin: "binding-darwin-ARCH",
  win32: "binding-win32-ARCH-msvc",
  linux: "binding-linux-ARCH-gnu",
};
const findMissingBinding = (): string | undefined =>
  archs
    .map((name) =>
      path.join(
        findParserPackage(),
        "../@oxc-parser",
        (bindingOf[system] ?? "").replace("ARCH", name),
      ),
    )
    .find((directory) => !existsSync(directory));
// `pnpm run` removes the ones of another arch, installed before it
if (findMissingBinding() !== undefined) {
  const cpus = new Set([process.arch, ...archs]);
  const platforms = new Set([process.platform, system]);
  spawnSync(
    "pnpm",
    [
      "install",
      "--frozen-lockfile",
      `--cpu=${[...cpus].join(",")}`,
      `--os=${[...platforms].join(",")}`,
      "--libc=glibc",
    ],
    {
      cwd: root,
      env: withoutSecrets(process.env),
      stdio: "inherit",
      shell: process.platform === "win32",
    },
  );
}
const missingBinding = findMissingBinding();
if (missingBinding !== undefined) {
  throw new Error(`${missingBinding} could not be installed`);
}

rmSync(path.join(root, "dist"), { recursive: true, force: true });
await import("./bundleServer.ts");
const { status } = spawnSync(
  process.execPath,
  [createRequire(import.meta.url).resolve("electron-builder/cli.js"), ...args],
  { cwd: root, env: environment, stdio: "inherit" },
);
if (status !== 0) throw new Error("electron-builder failed");

/** where electron-builder leaves the app, and its executable in it */
const packagedApp = (arch: string): [directory: string, executable: string] => {
  if (system === "darwin") {
    return [
      `${arch === "x64" ? "mac" : `mac-${arch}`}/reviewflow.app`,
      "Contents/MacOS/reviewflow",
    ];
  }
  return system === "win32"
    ? ["win-unpacked", "reviewflow.exe"]
    : ["linux-unpacked", "reviewflow"];
};
for (const name of archs) {
  const [directory, executable] = packagedApp(name);
  const binaries = findBinaries(path.join(root, "dist", directory));
  const problems = findArchProblems(name, executable, binaries);
  if (problems.length > 0) {
    throw new Error(
      `${directory} is not an app for ${name}:\n${problems.join("\n")}`,
    );
  }
  console.log(
    `${directory}: ${String(binaries.length)} binaries, all for ${name}`,
  );
}
