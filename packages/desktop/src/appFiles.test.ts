import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { getAppFileCandidates } from "./appFiles.ts";

const directory = join("/", "app", "web");

describe("getAppFileCandidates", () => {
  test("looks for the page before the file, then for the index", () => {
    expect(getAppFileCandidates(directory, "app://bundle/about?a=1")).toEqual([
      join(directory, "about.html"),
      join(directory, "about/index.html"),
      join(directory, "about"),
      join(directory, "index.html"),
    ]);
  });

  test("answers the root with the index", () => {
    expect(getAppFileCandidates(directory, "app://bundle/")).toEqual([
      join(directory, "index.html"),
    ]);
  });

  test("does not answer a missing script with a page", () => {
    expect(
      getAppFileCandidates(directory, "app://bundle/old.js"),
    ).not.toContain(join(directory, "index.html"));
  });

  test("decodes the name of a file", () => {
    expect(getAppFileCandidates(directory, "app://bundle/a%20b.png")).toContain(
      join(directory, "a b.png"),
    );
  });

  test.each([
    "app://bundle/..%2F..%2Fetc%2Fpasswd.txt",
    "app://bundle/..%2Fweb-secrets.txt",
    "app://bundle/%E0%A4%A",
  ])("never leaves the directory: %s", (url) => {
    expect(getAppFileCandidates(directory, url)).toEqual([]);
  });
});
