import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUserTransport } from "./userTransport.ts";

const accessToken = "gh-secret-token";
const fetchMock = vi.fn<typeof fetch>();

const answer = (
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers,
  });

const readDiff = (): Promise<string> =>
  createUserTransport(accessToken).text({
    path: "repos/org/repo/compare/a...b",
    accept: "application/vnd.github.diff",
  });

const query = (): Promise<unknown> =>
  createUserTransport(accessToken).graphql("query Viewer { viewer { login } }");

const rejectionOf = async (promise: Promise<unknown>): Promise<Error> => {
  try {
    await promise;
  } catch (error) {
    return error as Error;
  }
  throw new Error("expected a rejection");
};

describe("createUserTransport", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({
      now: new Date("2026-12-26T12:00:00Z"),
      toFake: ["Date"],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    fetchMock.mockReset();
  });

  it("sends the request with the user's token", async () => {
    fetchMock.mockResolvedValue(answer(200, "diff --git"));

    await expect(readDiff()).resolves.toBe("diff --git");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.github.com/repos/org/repo/compare/a...b");
    expect(init?.headers).toMatchObject({
      authorization: `Bearer ${accessToken}`,
      accept: "application/vnd.github.diff",
    });
  });

  it("asks to sign in again once the authorization expired", async () => {
    fetchMock.mockResolvedValue(answer(401, { message: "Bad credentials" }));

    await expect(readDiff()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("says when the rate limit resets", async () => {
    fetchMock.mockResolvedValue(
      answer(
        403,
        { message: "API rate limit exceeded" },
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Date.now() / 1000 + 11.5 * 60),
        },
      ),
    );

    await expect(readDiff()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: expect.stringContaining("in 12 minutes") as string,
    });
  });

  it("does not take the primary limit's reset for a secondary one", async () => {
    fetchMock.mockResolvedValue(
      answer(
        403,
        { message: "You have exceeded a secondary rate limit" },
        { "x-ratelimit-remaining": "4000", "x-ratelimit-reset": "9999999999" },
      ),
    );

    await expect(readDiff()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: expect.stringContaining("in a few minutes") as string,
    });
  });

  it("finds a GraphQL rate limit in a 200", async () => {
    fetchMock.mockResolvedValue(
      answer(200, { errors: [{ type: "RATE_LIMITED", message: "exceeded" }] }),
    );

    await expect(query()).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("leaves a comment naming the rate limit alone", async () => {
    const data = { viewer: { login: 'RATE_LIMITED "type"' } };
    fetchMock.mockResolvedValue(answer(200, { data }));

    await expect(query()).resolves.toEqual({ data, errors: [] });
  });

  it("explains a diff GitHub finds too large", async () => {
    fetchMock.mockResolvedValue(answer(406, { message: "too_large" }));

    await expect(readDiff()).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("300 files") as string,
    });
  });

  it("keeps GitHub's own reason for any other refusal", async () => {
    fetchMock.mockResolvedValue(
      answer(403, { message: "Resource not accessible by integration" }),
    );

    await expect(readDiff()).rejects.toThrow(
      "Resource not accessible by integration",
    );
  });

  it("does not claim that an unanswered write did not land", async () => {
    fetchMock.mockRejectedValue(new DOMException("timeout", "TimeoutError"));

    await expect(
      createUserTransport(accessToken).rest({
        method: "PUT",
        path: "repos/org/repo/pulls/1/merge",
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: expect.stringContaining("read the pull request again") as string,
    });
  });

  it.each([
    ["401", () => fetchMock.mockResolvedValue(answer(401, {}))],
    ["403", () => fetchMock.mockResolvedValue(answer(403, {}))],
    ["500", () => fetchMock.mockResolvedValue(answer(500, {}))],
    ["network", () => fetchMock.mockRejectedValue(new TypeError("failed"))],
  ])("never puts the token in an error (%s)", async (name, arrange) => {
    arrange();

    const error = await rejectionOf(readDiff());

    expect(
      JSON.stringify([error, error.message, error.stack, error.cause]),
    ).not.toContain(accessToken);
  });
});
