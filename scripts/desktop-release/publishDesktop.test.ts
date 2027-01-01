import { rmSync } from "node:fs";
import { basename, join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { formatGhCall } from "./gh.ts";
import type { Gh } from "./gh.ts";
import { prepareFiles } from "./prepareFiles.ts";
import { publishDesktop } from "./publishDesktop.ts";
import { simulateGh } from "./simulateGh.ts";
import { createArtifacts } from "./tests/createArtifacts.ts";

const repository = "reviewflow/reviewflow";
const commit = "59999dac00000000000000000000000000000000";
const stableNames = [
  "SHA256SUMS",
  "latest-linux.yml",
  "latest-mac.yml",
  "latest.yml",
  "reviewflow-linux-x64.AppImage",
  "reviewflow-linux-x64.deb",
  "reviewflow-mac-arm64.dmg",
  "reviewflow-mac-x64.dmg",
  "reviewflow-windows-x64-setup.exe",
];

/** GitHub with a release per version, and none of the desktop app. */
const readGitHub: Gh = (args) => {
  const path = args.at(-1) ?? "";
  const minor = /\/tags\/v8\.(\d+)\.0$/.exec(path)?.[1];
  if (minor) {
    return Promise.resolve(
      JSON.stringify({ id: Number(minor), name: `v8.${minor}.0` }),
    );
  }
  return path.includes("/assets?")
    ? Promise.resolve("[[]]")
    : Promise.reject(new Error("gh: Not Found (HTTP 404)"));
};

const isWrite = (args: string[]): boolean =>
  args[0] === "release" || args[1] === "--method";

const summarizeCall = (args: string[]): string =>
  args[0] === "release"
    ? [
        args[1],
        args[2],
        ...args.slice(3).filter((arg) => arg.includes("next-")),
      ]
        .map((arg) => basename(arg ?? ""))
        .join(" ")
    : [args[2], args[3]?.replace(/-?\d+$/, "ID"), ...args.slice(4)]
        .filter((arg) => arg !== "-f" && arg !== "-F")
        .join(" ")
        .replace(`repos/${repository}/`, "");

describe("publishDesktop", () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true });
  });

  const prepareBuild = async (
    version: string,
    build?: string,
  ): Promise<string> => {
    const { root, artifactsDirectory } = createArtifacts(version, build);
    roots.push(root);
    const outputDirectory = join(root, "output");
    await prepareFiles({
      artifactsDirectory,
      outputDirectory,
      repository,
      version,
    });
    return outputDirectory;
  };

  const publish = (gh: Gh, version: string, directory: string) =>
    publishDesktop({
      gh,
      repository,
      version,
      commit,
      directory,
      force: false,
      retryDelay: 0,
    });
  const forcePublish = (gh: Gh, version: string, directory: string) =>
    publishDesktop({ gh, repository, version, commit, directory, force: true });

  test("publishes the first version, the feeds then the title last", async () => {
    const { gh, readAssets } = simulateGh(readGitHub);
    const calls: string[] = [];
    const result = await publish(
      (args) => {
        if (isWrite(args)) calls.push(summarizeCall(args));
        return gh(args);
      },
      "8.10.0",
      await prepareBuild("8.10.0"),
    );

    expect(result).toBe("published");
    expect(calls.filter((call) => !call.includes("assets/ID"))).toEqual([
      expect.stringMatching(
        /^upload v8\.10\.0( next-reviewflow-8\.10\.0-\S+){12}$/,
      ),
      `POST git/refs ref=refs/tags/desktop sha=${commit}`,
      "create desktop",
      "upload desktop next-SHA256SUMS next-reviewflow-linux-x64.AppImage next-reviewflow-linux-x64.deb next-reviewflow-mac-arm64.dmg next-reviewflow-mac-x64.dmg next-reviewflow-windows-x64-setup.exe",
      "upload desktop next-latest-linux.yml next-latest-mac.yml next-latest.yml",
      "PATCH releases/ID name=Desktop 8.10.0 prerelease=true",
    ]);
    expect(calls.at(-1)).toMatch(/^PATCH releases\/ID/);
    expect(
      readAssets("desktop")
        .map(({ name }) => name)
        .toSorted(),
    ).toEqual(stableNames);
    expect(readAssets("v8.10.0")).toHaveLength(12);
  });

  test("replaces each stable file in two calls, once all are uploaded", async () => {
    const { gh } = simulateGh(readGitHub);
    await publish(gh, "8.10.0", await prepareBuild("8.10.0"));
    const calls: string[] = [];
    await publish(
      (args) => {
        if (isWrite(args)) calls.push(summarizeCall(args));
        return gh(args);
      },
      "8.11.0",
      await prepareBuild("8.11.0"),
    );

    const desktopCalls = calls.slice(
      calls.findIndex((call) => call.startsWith("upload desktop")),
    );
    const replace = (name: string): string[] => [
      "DELETE releases/assets/ID",
      `PATCH releases/assets/ID name=${name}`,
    ];
    expect(desktopCalls).toEqual([
      expect.stringMatching(/^upload desktop next-SHA256SUMS/),
      ...[
        "SHA256SUMS",
        "reviewflow-linux-x64.AppImage",
        "reviewflow-linux-x64.deb",
        "reviewflow-mac-arm64.dmg",
        "reviewflow-mac-x64.dmg",
        "reviewflow-windows-x64-setup.exe",
      ].flatMap((name) => replace(name)),
      expect.stringMatching(/^upload desktop next-latest-linux\.yml/),
      ...["latest-linux.yml", "latest-mac.yml", "latest.yml"].flatMap((name) =>
        replace(name),
      ),
      "PATCH releases/ID name=Desktop 8.11.0 prerelease=true",
    ]);
  });

  test("does nothing for a published version, unless forced", async () => {
    const { gh, readAssets } = simulateGh(readGitHub);
    await publish(gh, "8.10.0", await prepareBuild("8.10.0"));
    const assets = [...readAssets("desktop")];
    const otherBuild = await prepareBuild("8.10.0", "2");

    expect(await publish(gh, "8.10.0", otherBuild)).toBe("alreadyPublished");
    expect(readAssets("desktop")).toEqual(assets);
    expect(await forcePublish(gh, "8.10.0", otherBuild)).toBe("published");
    expect(readAssets("desktop")).not.toEqual(assets);
  });

  test("refuses to go back to an older version, even forced", async () => {
    const { gh } = simulateGh(readGitHub);
    await publish(gh, "8.10.0", await prepareBuild("8.10.0"));
    await expect(
      forcePublish(gh, "8.9.0", await prepareBuild("8.9.0")),
    ).rejects.toThrow("8.9.0 is older than 8.10.0");
  });

  test.each([
    ["the same files", "1"],
    ["files built again", "2"],
  ])(
    "completes with %s a publication interrupted at any call",
    async (_, build) => {
      const previous = await prepareBuild("8.10.0");
      const interrupted = await prepareBuild("8.11.0");
      const next = await prepareBuild("8.11.0", build);
      const listDigests = (
        assets: ReturnType<ReturnType<typeof simulateGh>["readAssets"]>,
      ) => assets.map(({ name, digest }) => `${name} ${digest}`).toSorted();
      const expected = simulateGh(readGitHub);
      await publish(expected.gh, "8.11.0", next);

      let interruptions = 0;
      for (let failingCall = 1; ; failingCall++) {
        const { gh, readAssets } = simulateGh(readGitHub);
        await publish(gh, "8.10.0", previous);
        let writes = 0;
        try {
          await publish(
            (args) => {
              if (isWrite(args)) writes++;
              return writes >= failingCall
                ? Promise.reject(new Error(`failed: ${formatGhCall(args)}`))
                : gh(args);
            },
            "8.11.0",
            interrupted,
          );
          break;
        } catch (error) {
          expect(String(error)).toContain("failed: gh");
          interruptions++;
        }
        expect(await publish(gh, "8.11.0", next)).toBe("published");
        for (const tag of ["v8.11.0", "desktop"]) {
          expect(listDigests(readAssets(tag))).toEqual(
            listDigests(expected.readAssets(tag)),
          );
        }
      }
      // 3 uploads, 12 + 9 renames, 9 deletions and the title
      expect(interruptions).toBe(34);
    },
  );

  test("stops when GitHub does not hold what was sent", async () => {
    const { gh } = simulateGh(readGitHub);
    await expect(
      publish(
        async (args) => {
          const output = await gh(args);
          return args.includes("--slurp")
            ? output.replaceAll(/sha256:\w+/g, "sha256:0")
            : output;
        },
        "8.10.0",
        await prepareBuild("8.10.0"),
      ),
    ).rejects.toThrow("is not on the release v8.10.0 as it was sent");
  });
});
