import { describe, expect, it, vi } from "vitest";
import { desktopSystems, visitorSystemOf } from "./downloads.ts";

// out of this package's typescript project, which refuses an import of them
const releaseScripts = "../../../../../scripts/desktop-release";

describe("desktopSystems", () => {
  it("links every installer the release publishes, and nothing else", async () => {
    const { installers } = await vi.importActual<{ installers: string[] }>(
      `${releaseScripts}/prepareFiles.ts`,
    );
    const { desktopTag } = await vi.importActual<{ desktopTag: string }>(
      `${releaseScripts}/releases.ts`,
    );
    const urls = Object.values(desktopSystems).flatMap(({ downloads }) =>
      downloads.map(({ url }) => url),
    );
    expect(urls.toSorted()).toEqual(
      installers
        .map(
          (suffix) =>
            `https://github.com/christophehurpeau/reviewflow/releases/download/${desktopTag}/reviewflow-${suffix}`,
        )
        .toSorted(),
    );
  });
});

describe("visitorSystemOf", () => {
  it.each([
    [
      "mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    ],
    [
      "windows",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    ],
    [
      "linux",
      "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:142.0) Gecko/20100101 Firefox/142.0",
    ],
    [
      "unknown",
      "Mozilla/5.0 (X11; Linux aarch64; rv:142.0) Gecko/20100101 Firefox/142.0",
    ],
    [
      "unknown",
      "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    ],
    [
      "mobile",
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
    ],
    [
      "mobile",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    ],
    ["unknown", ""],
  ])("finds %s in %s", (system, userAgent) => {
    expect(visitorSystemOf({ userAgent, maxTouchPoints: 0 })).toBe(system);
  });

  it("tells an iPad, which says it is a Mac, by its touch screen", () => {
    const userAgent =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
    expect(visitorSystemOf({ userAgent, maxTouchPoints: 5 })).toBe("mobile");
  });
});
