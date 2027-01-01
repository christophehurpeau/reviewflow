import {
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { hashFile, prepareFiles } from "./prepareFiles.ts";
import { createArtifacts } from "./tests/createArtifacts.ts";

describe("prepareFiles", () => {
  const repository = "reviewflow/reviewflow";
  const version = "8.10.0";
  let root: string;
  let artifactsDirectory: string;
  let outputDirectory: string;

  beforeEach(() => {
    ({ root, artifactsDirectory } = createArtifacts(version));
    outputDirectory = join(root, "output");
  });
  afterEach(() => {
    rmSync(root, { recursive: true });
  });

  const prepare = (): Promise<void> =>
    prepareFiles({ artifactsDirectory, outputDirectory, repository, version });

  test("sorts the files by where they are published", async () => {
    await prepare();
    expect(readdirSync(join(outputDirectory, "versioned")).toSorted()).toEqual(
      [
        "linux-x64.AppImage",
        "linux-x64.deb",
        "mac-arm64.dmg",
        "mac-arm64.dmg.blockmap",
        "mac-arm64.zip",
        "mac-arm64.zip.blockmap",
        "mac-x64.dmg",
        "mac-x64.dmg.blockmap",
        "mac-x64.zip",
        "mac-x64.zip.blockmap",
        "windows-x64-setup.exe",
        "windows-x64-setup.exe.blockmap",
      ].map((suffix) => `reviewflow-8.10.0-${suffix}`),
    );
    expect(readdirSync(join(outputDirectory, "stable")).toSorted()).toEqual([
      "SHA256SUMS",
      "reviewflow-linux-x64.AppImage",
      "reviewflow-linux-x64.deb",
      "reviewflow-mac-arm64.dmg",
      "reviewflow-mac-x64.dmg",
      "reviewflow-windows-x64-setup.exe",
    ]);
    expect(readdirSync(join(outputDirectory, "feeds")).toSorted()).toEqual([
      "latest-linux.yml",
      "latest-mac.yml",
      "latest.yml",
    ]);
  });

  test("lists the checksums of the stable files", async () => {
    await prepare();
    const stable = join(outputDirectory, "stable");
    const lines = readFileSync(join(stable, "SHA256SUMS"), "utf8")
      .trimEnd()
      .split("\n");
    expect(lines).toHaveLength(5);
    for (const line of lines) {
      const [checksum, name] = line.split("  ") as [string, string];
      expect(await hashFile(join(stable, name), "sha256", "hex")).toBe(
        checksum,
      );
    }
  });

  test("names in the feeds the files of the versioned release", async () => {
    await prepare();
    const readUrls = (name: string): (string | undefined)[] =>
      [
        ...readFileSync(join(outputDirectory, "feeds", name), "utf8").matchAll(
          /url: "(.*)"/g,
        ),
      ].map(([, url]) => url);
    const base =
      "https://github.com/reviewflow/reviewflow/releases/download/v8.10.0/reviewflow-8.10.0";
    expect(readUrls("latest.yml")).toEqual([`${base}-windows-x64-setup.exe`]);
    expect(readUrls("latest-mac.yml").toSorted()).toEqual([
      `${base}-mac-arm64.dmg`,
      `${base}-mac-arm64.zip`,
      `${base}-mac-x64.dmg`,
      `${base}-mac-x64.zip`,
    ]);
    expect(readUrls("latest-linux.yml")).toEqual([
      `${base}-linux-x64.AppImage`,
      `${base}-linux-x64.deb`,
    ]);
  });

  test("refuses a missing file, with what electron-builder names it", async () => {
    renameSync(
      join(artifactsDirectory, "desktop-linux/reviewflow-8.10.0-linux-x64.deb"),
      join(
        artifactsDirectory,
        "desktop-linux/reviewflow-8.10.0-linux-amd64.deb",
      ),
    );
    await expect(prepare()).rejects.toThrow(
      "Missing in the builds: reviewflow-8.10.0-linux-x64.deb",
    );
  });

  test("refuses a feed without one of the archs", async () => {
    rmSync(join(artifactsDirectory, "desktop-mac/x64/latest-mac.yml"));
    await expect(prepare()).rejects.toThrow(
      "reviewflow-8.10.0-mac-x64.zip is not in latest-mac.yml",
    );
  });

  test("refuses a file which is not the one of the feed", async () => {
    writeFileSync(
      join(
        artifactsDirectory,
        "desktop-windows/reviewflow-8.10.0-windows-x64-setup.exe",
      ),
      "signed after the feed was written",
    );
    await expect(prepare()).rejects.toThrow(
      "latest.yml does not describe the reviewflow-8.10.0-windows-x64-setup.exe built",
    );
  });

  test("refuses the builds of another version", async () => {
    const path = join(artifactsDirectory, "desktop-windows/latest.yml");
    writeFileSync(
      path,
      readFileSync(path, "utf8").replace("version: 8.10.0", "version: 8.9.0"),
    );
    await expect(prepare()).rejects.toThrow("latest.yml is of 8.9.0");
  });
});
