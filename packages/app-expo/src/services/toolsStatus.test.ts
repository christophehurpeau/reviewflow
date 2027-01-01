import { describe, expect, it } from "vitest";
import { createGitHubTransport } from "@reviewflow/sdk";
import {
  areToolsReady,
  isGitHubLoginRefused,
  systemOf,
} from "./toolsStatus.ts";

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

/** what the sdk's transport raises, which the server passes on as it is */
const refusalOf = async (
  status: number,
  message: string,
  read: "graphql" | "text",
): Promise<Error> => {
  const transport = createGitHubTransport(() =>
    Promise.resolve({ status, body: JSON.stringify({ message }) }),
  );
  try {
    await (read === "graphql"
      ? transport.graphql("query { viewer { login } }")
      : transport.text({ path: "repos/octo-org/repo", accept: "text/plain" }));
  } catch (error) {
    return new Error((error as Error).message);
  }
  throw new Error("not refused");
};

describe("isGitHubLoginRefused", () => {
  it("knows a read GitHub answered 401", async () => {
    for (const read of ["graphql", "text"] as const) {
      expect(
        isGitHubLoginRefused(await refusalOf(401, "Bad credentials", read)),
      ).toBe(true);
    }
  });

  it("leaves other failures", async () => {
    for (const read of ["graphql", "text"] as const) {
      expect(
        isGitHubLoginRefused(await refusalOf(403, "rate limit", read)),
      ).toBe(false);
    }
    expect(isGitHubLoginRefused(new Error("reviewflow refused: 401"))).toBe(
      false,
    );
    expect(isGitHubLoginRefused(null)).toBe(false);
  });
});
