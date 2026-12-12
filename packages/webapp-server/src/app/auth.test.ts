import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores } from "@reviewflow/core";
import cookieParser from "cookie-parser";
import express from "express";
import {
  authCookieName,
  signAuthCookie,
  verifyAuthCookie,
} from "../auth/authCookie.ts";
import * as githubAuth from "../auth/github.ts";
import { revokeGithubToken } from "../auth/githubToken.ts";
import { callApp } from "../tests/callRouter.ts";
import { createFakeAuthSessions } from "../tests/fakeAuthSessions.ts";
import auth, { githubOAuthNonceCookie } from "./auth.ts";

const userAgent = "vitest";
const notStartedHere = "GitHub+sign+in+expired+or+was+not+started+here.";
const mongoStores = createFakeAuthSessions().mongoStores as MongoStores;

vi.mock("../auth/githubToken.ts", () => ({
  isGithubTokenGranted: vi.fn(),
  revokeGithubToken: vi.fn(() => Promise.resolve()),
}));

const createApp = (): express.Express => {
  const app = express();
  app.use(cookieParser());
  const router = express.Router();
  auth(router, mongoStores);
  app.use("/app", router);
  return app;
};

const headers = (nonce?: string): Record<string, string> => ({
  "user-agent": userAgent,
  host: "localhost:3000",
  ...(nonce ? { cookie: `${githubOAuthNonceCookie.name}=${nonce}` } : {}),
});

const callbackUrl = (state: object): string =>
  `/app/login-response?code=attacker-code&state=${encodeURIComponent(
    JSON.stringify(state),
  )}`;

const editorState = JSON.stringify({
  client: "vscode",
  state: "editor-nonce",
  scheme: "vscode",
});

const setCookies = (responseHeaders: Record<string, unknown>): string[] => {
  const setCookie = responseHeaders["set-cookie"];
  if (Array.isArray(setCookie)) return setCookie as string[];
  return typeof setCookie === "string" ? [setCookie] : [];
};

const stateOf = (location: string | undefined): Record<string, unknown> =>
  JSON.parse(new URL(location!).searchParams.get("state")!) as Record<
    string,
    unknown
  >;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.mocked(revokeGithubToken).mockClear();
});

describe("login", () => {
  it("stores the nonce sent in the state in an httpOnly cookie", async () => {
    const response = await callApp(createApp(), {
      method: "GET",
      url: "/app/login",
      headers: headers(),
    });

    const state = stateOf(response.location);
    const cookie = setCookies(response.headers).find((setCookie) =>
      setCookie.startsWith(`${githubOAuthNonceCookie.name}=`),
    );
    expect(response.location).toMatch(
      /^https:\/\/github\.com\/login\/oauth\/authorize/,
    );
    expect(state.nonce).toMatch(/^[\w-]{43}$/);
    expect(state.editor).toBeUndefined();
    expect(cookie).toContain(
      `${githubOAuthNonceCookie.name}=${state.nonce as string}`,
    );
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/app/login-response");
  });

  it("carries the editor's state next to the nonce", async () => {
    const response = await callApp(createApp(), {
      method: "GET",
      url: "/app/login?client=vscode&state=editor-nonce&scheme=cursor",
      headers: headers(),
    });

    const state = stateOf(response.location);
    expect(state.nonce).toMatch(/^[\w-]{43}$/);
    expect(JSON.parse(state.editor as string)).toEqual({
      client: "vscode",
      state: "editor-nonce",
      scheme: "cursor",
    });
  });
});

describe("login-response", () => {
  it("refuses a callback whose browser did not start the sign in", async () => {
    const getToken = vi.spyOn(githubAuth.oauth2, "getToken");

    const response = await callApp(createApp(), {
      method: "GET",
      url: callbackUrl({ nonce: "attacker-nonce" }),
      headers: headers(),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("refuses a callback whose state nonce differs from the cookie", async () => {
    const getToken = vi.spyOn(githubAuth.oauth2, "getToken");

    const response = await callApp(createApp(), {
      method: "GET",
      url: callbackUrl({ nonce: "attacker-nonce" }),
      headers: headers("victim-nonce"),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("refuses a state without nonce", async () => {
    const getToken = vi.spyOn(githubAuth.oauth2, "getToken");

    const response = await callApp(createApp(), {
      method: "GET",
      url: "/app/login-response?code=attacker-code",
      headers: headers("victim-nonce"),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("tells the editor, without a token, when the nonce does not match", async () => {
    const getToken = vi.spyOn(githubAuth.oauth2, "getToken");

    const response = await callApp(createApp(), {
      method: "GET",
      url: callbackUrl({ nonce: "attacker-nonce", editor: editorState }),
      headers: headers("victim-nonce"),
    });

    expect(response.body).toContain(
      "vscode://christophehurpeau.reviewflow-vscode/auth?state=editor-nonce&amp;error=",
    );
    expect(response.body).not.toContain("code=");
    expect(getToken).not.toHaveBeenCalled();
  });

  it("exchanges the code when the nonce matches, and clears the cookie", async () => {
    const getToken = vi
      .spyOn(githubAuth.oauth2, "getToken")
      .mockResolvedValue(undefined as never);

    const response = await callApp(createApp(), {
      method: "GET",
      url: callbackUrl({ nonce: "nonce-1" }),
      headers: headers("nonce-1"),
    });

    expect(getToken).toHaveBeenCalledOnce();
    expect(response.location).toBe(
      "http://localhost:8081/?error=Could+not+get+access+token",
    );
    expect(
      setCookies(response.headers).some(
        (cookie) =>
          cookie.startsWith(`${githubOAuthNonceCookie.name}=;`) &&
          cookie.includes("Path=/app/login-response"),
      ),
    ).toBe(true);
  });
});

describe("logout", () => {
  it("ends the session, so a copy of the cookie stops working", async () => {
    const token = await signAuthCookie(
      mongoStores,
      { id: 42, login: "someone", accessToken: "gh-token", time: 0 },
      userAgent,
    );

    const response = await callApp(createApp(), {
      method: "GET",
      url: "/app/logout",
      headers: { ...headers(), cookie: `${authCookieName}=${token}` },
    });

    expect(response.location).toBe("http://localhost:8081/?loggedOut=1");
    expect(
      setCookies(response.headers).some((cookie) =>
        cookie.startsWith(`${authCookieName}=;`),
      ),
    ).toBe(true);
    await expect(
      verifyAuthCookie(mongoStores, token, userAgent),
    ).resolves.toBeUndefined();
    expect(revokeGithubToken).toHaveBeenCalledWith("gh-token");
  });

  it("signs out without a cookie", async () => {
    const response = await callApp(createApp(), {
      method: "GET",
      url: "/app/logout",
      headers: headers(),
    });

    expect(response.location).toBe("http://localhost:8081/?loggedOut=1");
    expect(revokeGithubToken).not.toHaveBeenCalled();
  });
});
