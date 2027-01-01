import { describe, expect, test } from "vitest";
import {
  formatUpdateFeed,
  mergeUpdateFeeds,
  parseUpdateFeed,
} from "./updateFeed.ts";

const sha512 =
  "//WRx0TngE5E1rZK20PdZozUGSiEYW9xhzJ836ipa2Nd5ZwkI6h3ayS0cqWSuMwY9HxHnOuw1Is0cv4PriqFVw==";

const createMacFeed = (arch: string, version = "8.10.0") => `version: ${version}
files:
  - url: reviewflow-${version}-mac-${arch}.zip
    sha512: ${sha512}
    size: 122551651
  - url: reviewflow-${version}-mac-${arch}.dmg
    sha512: ${sha512}
    size: 125551651
path: reviewflow-${version}-mac-${arch}.zip
sha512: ${sha512}
releaseDate: '2026-12-26T22:02:29.704Z'
`;

const linuxFeed = `version: 8.10.0
files:
  - url: reviewflow-8.10.0-linux-x64.AppImage
    sha512: ${sha512}
    size: 123819878
    blockMapSize: 130123
  - url: reviewflow-8.10.0-linux-x64.deb
    sha512: ${sha512}
    size: 93819878
path: reviewflow-8.10.0-linux-x64.AppImage
sha512: ${sha512}
releaseDate: '2026-12-26T22:02:12.550Z'
`;

describe("parseUpdateFeed", () => {
  test("reads what electron-builder writes", () => {
    expect(parseUpdateFeed(linuxFeed)).toEqual({
      version: "8.10.0",
      releaseDate: "2026-12-26T22:02:12.550Z",
      files: [
        {
          url: "reviewflow-8.10.0-linux-x64.AppImage",
          sha512,
          size: 123_819_878,
          blockMapSize: 130_123,
        },
        {
          url: "reviewflow-8.10.0-linux-x64.deb",
          sha512,
          size: 93_819_878,
        },
      ],
    });
  });

  test("reads the line ends of a Windows build", () => {
    expect(parseUpdateFeed(linuxFeed.replaceAll("\n", "\r\n"))).toEqual(
      parseUpdateFeed(linuxFeed),
    );
  });

  test.each([
    ["a text on several lines", "releaseNotes: |-\n  Hello\n"],
    ["an unknown key", "stagingPercentage: 10\n"],
    ["another map", "packages:\n  x64:\n    size: 1\n"],
  ])("refuses %s rather than dropping it", (_, lines) => {
    expect(() => parseUpdateFeed(linuxFeed + lines)).toThrow(/update feed/);
  });
});

describe("mergeUpdateFeeds", () => {
  test("puts the files of both archs in one feed", () => {
    const merged = mergeUpdateFeeds([
      parseUpdateFeed(createMacFeed("arm64")),
      parseUpdateFeed(createMacFeed("x64")),
    ]);
    expect(merged.files.map(({ url }) => url)).toEqual([
      "reviewflow-8.10.0-mac-arm64.zip",
      "reviewflow-8.10.0-mac-arm64.dmg",
      "reviewflow-8.10.0-mac-x64.zip",
      "reviewflow-8.10.0-mac-x64.dmg",
    ]);
  });

  test("refuses two versions", () => {
    expect(() =>
      mergeUpdateFeeds([
        parseUpdateFeed(createMacFeed("arm64")),
        parseUpdateFeed(createMacFeed("x64", "8.9.0")),
      ]),
    ).toThrow("Update feeds of two versions");
  });

  test("refuses when there is none", () => {
    expect(() => mergeUpdateFeeds([])).toThrow("No update feed to merge");
  });
});

test("formatUpdateFeed writes a feed which reads back the same", () => {
  const feed = parseUpdateFeed(linuxFeed);
  const content = formatUpdateFeed(feed);
  expect(content).toContain('version: "8.10.0"\nfiles:\n  - url: "reviewflow-');
  expect(content).toContain("    blockMapSize: 130123\n");
  expect(parseUpdateFeed(content.replaceAll(/"(.*)"/g, "'$1'"))).toEqual(feed);
});
