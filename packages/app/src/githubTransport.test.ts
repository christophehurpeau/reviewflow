/* oxlint-disable typescript/require-await */
import { describe, expect, test, vi } from "vitest";
import {
  createAuthenticatedSend,
  ghCandidates,
  ghTimedOutCode,
  ghTokenOf,
  runCommand,
} from "./githubTransport.ts";

const request = {
  method: "GET",
  path: "user",
  accept: "x",
  body: undefined,
} as const;

describe("createAuthenticatedSend", () => {
  test("reads the token once and reuses it", async () => {
    const readToken = vi.fn(async () => "t1");
    const sendRaw = vi.fn(async () => ({ status: 200, body: "{}" }));
    const send = createAuthenticatedSend({ readToken, sendRaw });
    await send(request);
    await send(request);
    expect(readToken).toHaveBeenCalledTimes(1);
    expect(sendRaw).toHaveBeenCalledWith(request, "t1");
  });

  test("re-reads the token after a 401 and retries once", async () => {
    const tokens = ["old", "new"];
    const readToken = vi.fn(async () => tokens.shift()!);
    const sendRaw = vi.fn(async (_r: unknown, token: string) =>
      token === "old" ? { status: 401, body: "" } : { status: 200, body: "ok" },
    );
    const send = createAuthenticatedSend({ readToken, sendRaw });
    expect(await send(request)).toEqual({ status: 200, body: "ok" });
    expect(readToken).toHaveBeenCalledTimes(2);
  });

  test("does not remember a failed read", async () => {
    const readToken = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error("no token"))
      .mockResolvedValue("t");
    const send = createAuthenticatedSend({
      readToken,
      sendRaw: async () => ({ status: 200, body: "" }),
    });
    await expect(send(request)).rejects.toThrow("no token");
    await expect(send(request)).resolves.toEqual({ status: 200, body: "" });
  });
});

describe("ghCandidates", () => {
  test("looks for gh in PATH, then in the usual folders", () => {
    expect(ghCandidates("linux", { PATH: "/a::/b" })).toEqual([
      "/a/gh",
      "/b/gh",
      "/opt/homebrew/bin/gh",
      "/usr/local/bin/gh",
      "/usr/bin/gh",
    ]);
  });

  test("looks for gh.exe in the Path of Windows, quotes dropped, then in its installers' folders", () => {
    expect(
      ghCandidates("win32", {
        Path: 'C:\\Windows;"C:\\My Tools";',
        ProgramFiles: "C:\\Program Files",
        USERPROFILE: "C:\\Users\\me",
      }),
    ).toEqual([
      "C:\\Windows\\gh.exe",
      "C:\\My Tools\\gh.exe",
      "C:\\Program Files\\GitHub CLI\\gh.exe",
      "C:\\Users\\me\\scoop\\shims\\gh.exe",
    ]);
  });

  test.each(["darwin", "win32"] as const)(
    "takes the override alone on %s",
    (system) => {
      expect(
        ghCandidates(system, { PATH: "/a", REVIEWFLOW_APP_GH_PATH: "/x/gh" }),
      ).toEqual(["/x/gh"]);
    },
  );
});

describe("ghTokenOf", () => {
  const answer = { stdout: "", stderr: "", code: 0, timedOut: false };

  test("reads the token", () => {
    expect(ghTokenOf({ ...answer, stdout: "t\n" })).toBe("t");
  });

  test("tells gh has none", () => {
    expect(() =>
      ghTokenOf({ ...answer, code: 1, stderr: "no oauth token found\n" }),
    ).toThrow("gh has no GitHub token: no oauth token found");
  });

  test("tells a gh killed for not answering apart", () => {
    expect(() => ghTokenOf({ ...answer, code: null, timedOut: true })).toThrow(
      expect.objectContaining({ code: ghTimedOutCode }),
    );
  });
});

describe("runCommand", () => {
  test("kills a command past its timeout, and says so", async () => {
    const result = await runCommand(
      process.execPath,
      ["-e", "setInterval(() => {}, 1000)"],
      50,
    );
    expect(result.timedOut).toBe(true);
  });
});
