import { afterEach, describe, expect, it, vi } from "vitest";
import { isGithubTokenGranted, revokeGithubToken } from "./githubToken.ts";

const mockFetch = (response: Response | Error) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(() =>
      response instanceof Error
        ? Promise.reject(response)
        : Promise.resolve(response),
    );

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isGithubTokenGranted", () => {
  it("asks github as the oauth app, with the token in the body", async () => {
    const fetch = mockFetch(new Response("{}", { status: 200 }));

    await expect(isGithubTokenGranted("gh-token")).resolves.toBe(true);

    const [url, init] = fetch.mock.calls[0]!;
    const headers = init?.headers as Record<string, string> | undefined;
    expect(url).toBe(
      "https://api.github.com/applications/test-github-client-id/token",
    );
    expect(init?.method).toBe("POST");
    expect(headers?.Authorization).toBe(
      `Basic ${Buffer.from("test-github-client-id:test-github-client-secret").toString("base64")}`,
    );
    expect(init?.body).toBe(JSON.stringify({ access_token: "gh-token" }));
  });

  it("is false once github no longer knows the token", async () => {
    mockFetch(new Response("", { status: 404 }));

    await expect(isGithubTokenGranted("gh-token")).resolves.toBe(false);
  });

  it.each([
    ["an error status", new Response("", { status: 503 })],
    ["a network failure", new Error("ECONNRESET")],
  ])("cannot tell on %s", async (_, response) => {
    mockFetch(response);

    await expect(isGithubTokenGranted("gh-token")).resolves.toBeUndefined();
  });
});

describe("revokeGithubToken", () => {
  it("deletes the token on github", async () => {
    const fetch = mockFetch(new Response(null, { status: 204 }));

    await revokeGithubToken("gh-token");

    expect(fetch.mock.calls[0]![1]?.method).toBe("DELETE");
  });

  it("never throws, so signing out does not depend on github", async () => {
    mockFetch(new Error("ECONNRESET"));

    await expect(revokeGithubToken("gh-token")).resolves.toBeUndefined();
  });
});
