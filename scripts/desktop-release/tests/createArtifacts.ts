import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const hash = (content: string): string =>
  createHash("sha512").update(content).digest("base64");

const formatFeed = (
  version: string,
  files: { name: string; content: string; blockMapSize?: number }[],
): string =>
  [
    `version: ${version}`,
    "files:",
    ...files.flatMap(({ name, content, blockMapSize }) => [
      `  - url: ${name}`,
      `    sha512: ${hash(content)}`,
      `    size: ${content.length}`,
      ...(blockMapSize ? [`    blockMapSize: ${blockMapSize}`] : []),
    ]),
    `path: ${files[0]?.name}`,
    `sha512: ${hash(files[0]?.content ?? "")}`,
    "releaseDate: '2026-12-26T22:02:29.704Z'",
    "",
  ].join("\n");

/** The artifacts of the build jobs, as `actions/download-artifact` leaves them. */
export const createArtifacts = (
  version: string,
  /** Two builds of a version never have the same bytes. */
  build = "1",
): { root: string; artifactsDirectory: string } => {
  const root = mkdtempSync(join(tmpdir(), "desktop-release-"));
  const artifactsDirectory = join(root, "artifacts");
  const write = (artifact: string, name: string, content: string): void => {
    mkdirSync(join(artifactsDirectory, artifact), { recursive: true });
    writeFileSync(join(artifactsDirectory, artifact, name), content);
  };
  const createFile = (suffix: string, blockMapSize?: number) => ({
    name: `reviewflow-${version}-${suffix}`,
    content: `${suffix} ${version} ${build}`,
    blockMapSize,
  });
  const writeBuild = (
    artifact: string,
    feedName: string,
    files: ReturnType<typeof createFile>[],
  ): void => {
    for (const { name, content } of files) write(artifact, name, content);
    write(artifact, feedName, formatFeed(version, files));
  };

  // one directory per arch: the feeds of both have the same name
  for (const arch of ["arm64", "x64"]) {
    writeBuild(`desktop-mac/${arch}`, "latest-mac.yml", [
      createFile(`mac-${arch}.zip`),
      createFile(`mac-${arch}.dmg`),
    ]);
    for (const suffix of [`mac-${arch}.zip`, `mac-${arch}.dmg`]) {
      const { name, content } = createFile(`${suffix}.blockmap`);
      write(`desktop-mac/${arch}`, name, content);
    }
  }
  writeBuild("desktop-windows", "latest.yml", [
    createFile("windows-x64-setup.exe"),
  ]);
  const blockmap = createFile("windows-x64-setup.exe.blockmap");
  write("desktop-windows", blockmap.name, blockmap.content);
  writeBuild("desktop-linux", "latest-linux.yml", [
    createFile("linux-x64.AppImage", 130_123),
    createFile("linux-x64.deb"),
  ]);
  return { root, artifactsDirectory };
};
