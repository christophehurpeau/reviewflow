import { describe, expect, test } from "vitest";
import type { RunningApp } from "./nativeApp.ts";
import { macArchOf, offersNativeApp } from "./nativeApp.ts";

const intelOnAppleSilicon: RunningApp = {
  platform: "darwin",
  arch: "x64",
  isTranslated: true,
};

describe("macArchOf", () => {
  test.each([
    ["Apple silicon", "arm64", false, "arm64"],
    ["Intel", "x64", false, "x64"],
    ["the Intel version on Apple silicon", "x64", true, "arm64"],
  ] as const)("of %s", (_name, arch, isTranslated, expected) => {
    expect(macArchOf({ arch, isTranslated })).toBe(expected);
  });
});

describe("offersNativeApp", () => {
  test("to the Intel version on Apple silicon, until declined", () => {
    expect(offersNativeApp(intelOnAppleSilicon, false)).toBe(true);
    expect(offersNativeApp(intelOnAppleSilicon, true)).toBe(false);
  });

  test.each<[string, Partial<RunningApp>]>([
    ["Apple silicon", { arch: "arm64", isTranslated: false }],
    ["Intel", { isTranslated: false }],
    ["Windows on arm, which has no version of its own", { platform: "win32" }],
  ])("not on %s", (_name, app) => {
    expect(offersNativeApp({ ...intelOnAppleSilicon, ...app }, false)).toBe(
      false,
    );
  });
});
