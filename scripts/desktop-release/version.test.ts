import { describe, expect, test } from "vitest";
import {
  compareVersions,
  formatDesktopTitle,
  parseDesktopTitle,
  parseReleaseTag,
} from "./version.ts";

describe("parseReleaseTag", () => {
  test("reads the version", () => {
    expect(parseReleaseTag("v8.10.0")).toBe("8.10.0");
  });

  test.each(["8.10.0", "desktop", "v8.10", "v8.10.0-beta.1", "v1.0.0\nx=y"])(
    "refuses %j",
    (tag) => {
      expect(() => parseReleaseTag(tag)).toThrow("Not the tag of a release");
    },
  );
});

test("compareVersions compares numbers", () => {
  expect(
    ["8.10.0", "8.9.1", "10.0.0", "8.9.0", "8.9.10"].toSorted(compareVersions),
  ).toEqual(["8.9.0", "8.9.1", "8.9.10", "8.10.0", "10.0.0"]);
});

test("the title of the release holds the version once published", () => {
  expect(parseDesktopTitle(formatDesktopTitle("8.10.0"))).toBe("8.10.0");
  expect(parseDesktopTitle("Desktop")).toBeNull();
});
