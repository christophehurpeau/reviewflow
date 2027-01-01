import { describe, expect, test, vi } from "vitest";
import { ghMissingCode, ghTimedOutCode } from "./githubTransport.ts";
import { createToolsStatusReader } from "./toolsStatus.ts";

const succeed = (): Promise<string> => Promise.resolve("secret-token");

const fail = (message: string, code?: string) => (): Promise<never> =>
  Promise.reject(Object.assign(new Error(message), { code }));

describe("createToolsStatusReader", () => {
  test("answers ready, without the token", async () => {
    const read = createToolsStatusReader({
      readGhToken: succeed,
      readGitVersion: succeed,
    });

    expect(await read()).toEqual({ gh: "ready", git: "ready", detail: null });
  });

  test.each([ghMissingCode, "ENOENT"])(
    "tells gh is missing from %s",
    async (code) => {
      const read = createToolsStatusReader({
        readGhToken: fail("gh was not found", code),
        readGitVersion: succeed,
      });

      expect(await read()).toEqual({
        gh: "missing",
        git: "ready",
        detail: "gh was not found",
      });
    },
  );

  test("does not call a gh which did not answer logged out", async () => {
    const read = createToolsStatusReader({
      readGhToken: fail("gh did not answer", ghTimedOutCode),
      readGitVersion: succeed,
    });

    expect(await read()).toEqual({
      gh: "ready",
      git: "ready",
      detail: "gh did not answer",
    });
  });

  test("tells gh is logged out and git missing, with both reasons", async () => {
    const read = createToolsStatusReader({
      readGhToken: fail("gh has no GitHub token"),
      readGitVersion: fail("git --version failed"),
    });

    expect(await read()).toEqual({
      gh: "loggedOut",
      git: "missing",
      detail: "gh has no GitHub token\ngit --version failed",
    });
  });

  test("shares one probe between concurrent calls, and probes again after", async () => {
    const readGhToken = vi.fn(succeed);
    const read = createToolsStatusReader({
      readGhToken,
      readGitVersion: succeed,
    });

    await Promise.all([read(), read()]);
    expect(readGhToken).toHaveBeenCalledTimes(1);
    await read();
    expect(readGhToken).toHaveBeenCalledTimes(2);
  });
});
