import { promisify } from "node:util";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores } from "@reviewflow/core";
import jsonwebtoken from "jsonwebtoken";
import { createFakeAuthSessions } from "../tests/fakeAuthSessions.ts";
import type { AuthInfo } from "./authCookie.ts";
import {
  endAuthSession,
  githubTokenCheckIntervalMs,
  signAuthCookie,
  signAuthToken,
  verifyAuthCookie,
  vscodeUserAgent,
} from "./authCookie.ts";
import { isGithubTokenGranted, revokeGithubToken } from "./githubToken.ts";

vi.mock("./githubToken.ts", () => ({
  isGithubTokenGranted: vi.fn(),
  revokeGithubToken: vi.fn(() => Promise.resolve()),
}));

const authInfo: AuthInfo = {
  id: 42,
  login: "someone",
  accessToken: "gh-token",
  time: 0,
};

let fakeAuthSessions = createFakeAuthSessions();
let mongoStores = fakeAuthSessions.mongoStores as MongoStores;

beforeEach(() => {
  vi.clearAllMocks();
  fakeAuthSessions = createFakeAuthSessions();
  mongoStores = fakeAuthSessions.mongoStores as MongoStores;
});

/** the session of the only token signed in the test */
const onlySession = () => {
  const [session] = fakeAuthSessions.sessions.values();
  return session!;
};

const ageGithubCheck = (): void => {
  const session = onlySession();
  fakeAuthSessions.sessions.set(session._id, {
    ...session,
    githubTokenCheckedAt: new Date(
      Date.now() - githubTokenCheckIntervalMs - 1000,
    ),
  });
};

describe("verifyAuthCookie", () => {
  it("returns the auth info and its session when the user agent matches", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toEqual({ ...authInfo, sessionId: onlySession()._id });
    expect(onlySession()).toMatchObject({ userId: 42, client: "browser" });
  });

  it("rejects a cookie replayed without a user agent", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");

    await expect(
      verifyAuthCookie(mongoStores, token, undefined),
    ).resolves.toBeUndefined();
    await expect(
      verifyAuthCookie(mongoStores, token, ""),
    ).resolves.toBeUndefined();
  });

  it("rejects a cookie signed without a user agent but replayed with one", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, undefined);

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toBeUndefined();
    await expect(
      verifyAuthCookie(mongoStores, token, undefined),
    ).resolves.toMatchObject({ id: 42 });
  });

  it("rejects a validly signed cookie whose session was ended", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");
    fakeAuthSessions.sessions.clear();

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toBeUndefined();
  });

  it("rejects a cookie signed before sessions existed, which has no jti", async () => {
    const token = (await promisify(jsonwebtoken.sign as any)(
      authInfo,
      process.env.AUTH_SECRET_KEY,
      { algorithm: "HS512", audience: "vitest", expiresIn: "10 days" },
    )) as string;

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toBeUndefined();
  });

  it("does not ask github again before the check interval", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");

    await verifyAuthCookie(mongoStores, token, "vitest");

    expect(isGithubTokenGranted).not.toHaveBeenCalled();
  });

  it("ends the session once github says the grant was revoked", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");
    ageGithubCheck();
    vi.mocked(isGithubTokenGranted).mockResolvedValue(false);

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toBeUndefined();
    expect(isGithubTokenGranted).toHaveBeenCalledWith("gh-token");
    expect(fakeAuthSessions.sessions.size).toBe(0);
  });

  it("records github's confirmation of the grant", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");
    ageGithubCheck();
    vi.mocked(isGithubTokenGranted).mockResolvedValue(true);

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toMatchObject({ id: 42 });
    expect(
      Date.now() - onlySession().githubTokenCheckedAt.getTime(),
    ).toBeLessThan(githubTokenCheckIntervalMs);
  });

  it("keeps the session when github cannot tell, and asks again next time", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");
    ageGithubCheck();
    vi.mocked(isGithubTokenGranted).mockResolvedValue(undefined);

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toMatchObject({ id: 42 });
    await verifyAuthCookie(mongoStores, token, "vitest");
    expect(isGithubTokenGranted).toHaveBeenCalledTimes(2);
  });
});

describe("signAuthToken", () => {
  it("verifies against the editor's own user agent, which is the audience", async () => {
    const token = await signAuthToken(mongoStores, authInfo, vscodeUserAgent);

    await expect(
      verifyAuthCookie(mongoStores, token, vscodeUserAgent),
    ).resolves.toMatchObject({ id: 42, login: "someone" });
    expect(onlySession().client).toBe("editor");
  });

  it("does not accept an editor token sent from a browser", async () => {
    const token = await signAuthToken(mongoStores, authInfo, vscodeUserAgent);

    await expect(
      verifyAuthCookie(mongoStores, token, "Mozilla/5.0"),
    ).resolves.toBeUndefined();
  });
});

describe("endAuthSession", () => {
  it("ends the session for every copy of the token and revokes its github token", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");
    const otherToken = await signAuthCookie(mongoStores, authInfo, "vitest");

    await endAuthSession(mongoStores, token, "vitest");

    await expect(
      verifyAuthCookie(mongoStores, token, "vitest"),
    ).resolves.toBeUndefined();
    expect(revokeGithubToken).toHaveBeenCalledWith("gh-token");
    // another sign in of the same user is another session
    await expect(
      verifyAuthCookie(mongoStores, otherToken, "vitest"),
    ).resolves.toMatchObject({ id: 42 });
  });

  it("does not call github again for a session already ended", async () => {
    const token = await signAuthCookie(mongoStores, authInfo, "vitest");

    await endAuthSession(mongoStores, token, "vitest");
    await endAuthSession(mongoStores, token, "vitest");

    expect(revokeGithubToken).toHaveBeenCalledOnce();
  });

  it("does nothing for a token it cannot verify", async () => {
    await endAuthSession(mongoStores, "not-a-jwt", "vitest");

    expect(revokeGithubToken).not.toHaveBeenCalled();
  });
});
