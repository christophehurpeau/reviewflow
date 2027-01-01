import { describe, expect, it } from "vitest";
import { areToolsReady, systemOf } from "./toolsStatus.ts";

describe("areToolsReady", () => {
  it("is ready only when both gh and git are", () => {
    expect(areToolsReady({ gh: "ready", git: "ready", detail: null })).toBe(
      true,
    );
    expect(areToolsReady({ gh: "loggedOut", git: "ready", detail: null })).toBe(
      false,
    );
    expect(areToolsReady({ gh: "ready", git: "missing", detail: null })).toBe(
      false,
    );
  });
});

describe("systemOf", () => {
  it("reads the desktop app's platform before the user agent", () => {
    expect(systemOf("darwin", "Windows NT 10.0")).toBe("mac");
    expect(systemOf("win32", "")).toBe("windows");
    expect(systemOf("linux", "Macintosh")).toBe("linux");
  });

  it("reads the user agent without a platform", () => {
    expect(
      systemOf(undefined, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"),
    ).toBe("mac");
    expect(systemOf(undefined, "Mozilla/5.0 (Windows NT 10.0; Win64)")).toBe(
      "windows",
    );
    expect(systemOf(undefined, "Mozilla/5.0 (X11; Linux x86_64)")).toBe(
      "linux",
    );
  });
});
