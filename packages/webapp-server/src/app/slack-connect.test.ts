import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores, Org, OrgMember } from "@reviewflow/core";
import cookieParser from "cookie-parser";
import express from "express";
import { authCookieName, signAuthCookie } from "../auth/authCookie.ts";
import { toNonceCookieValue } from "../auth/oauthNonce.ts";
import { slackOAuth2Version2 } from "../auth/slack.ts";
import { callBotApiBestEffort, callBotApiForJson } from "../botApi.ts";
import { callApp } from "../tests/callRouter.ts";
import { createFakeAuthSessions } from "../tests/fakeAuthSessions.ts";
import slackConnect, { slackOAuthNonceCookie } from "./slack-connect.ts";

vi.mock("../botApi.ts", () => ({
  callBotApi: vi.fn(() => Promise.resolve()),
  callBotApiBestEffort: vi.fn(() => Promise.resolve()),
  callBotApiForJson: vi.fn(),
}));

const userAgent = "vitest";
const userId = 42;
const orgId = 7;

const partialUpdateOne = vi.fn(() => Promise.resolve());
const upsertSlackTeam = vi.fn(() => Promise.resolve());
const fakeAuthSessions = createFakeAuthSessions();

const createApp = ({
  orgMember,
  orgStatus,
}: {
  orgMember?: Partial<OrgMember>;
  orgStatus?: Org["status"];
}): express.Express => {
  const mongoStores = {
    ...fakeAuthSessions.mongoStores,
    orgs: {
      findByKey: () =>
        Promise.resolve({
          _id: orgId,
          login: "reviewflow",
          slackTeamId: "T1",
          status: orgStatus,
        }),
      partialUpdateOne,
    },
    slackTeams: { upsertOne: upsertSlackTeam },
    slackTeamInstallations: { insertOne: () => Promise.resolve() },
    orgMembers: {
      findOne: () => Promise.resolve(orgMember),
      partialUpdateMany: vi.fn(() => Promise.resolve()),
    },
  } as unknown as MongoStores;

  const app = express();
  app.use(cookieParser());
  const router = express.Router();
  slackConnect(router, mongoStores);
  app.use("/app", router);

  return app;
};

const authenticatedHeaders = async (
  extraCookies = "",
): Promise<Record<string, string>> => {
  const token = await signAuthCookie(
    fakeAuthSessions.mongoStores as MongoStores,
    { id: userId, login: "someone", accessToken: "gh-token", time: 0 },
    userAgent,
  );
  return {
    "user-agent": userAgent,
    cookie: `${authCookieName}=${token}${extraCookies ? `; ${extraCookies}` : ""}`,
    host: "localhost:3000",
  };
};

/** as stored for the session `authenticatedHeaders` creates next */
const nonceCookie = (nonce: string): string => {
  const sessionId = `session-${fakeAuthSessions.sessions.size + 1}`;
  return `${slackOAuthNonceCookie.name}=${toNonceCookieValue(nonce, sessionId)}`;
};

const installCallbackUrl = (nonce?: string): string =>
  `/app/slack-connect-response?code=attacker-code&state=${encodeURIComponent(
    JSON.stringify({ orgId, orgLogin: "reviewflow", isInstall: true, nonce }),
  )}`;

const setCookies = (headers: Record<string, unknown>): string[] => {
  const setCookie = headers["set-cookie"];
  if (Array.isArray(setCookie)) return setCookie as string[];
  return typeof setCookie === "string" ? [setCookie] : [];
};

const notAMember = "not-org-member";

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("membership", () => {
  it("refuses to start the slack install for an org the user is not in", async () => {
    const app = createApp({ orgMember: undefined });

    const response = await callApp(app, {
      method: "GET",
      url: `/app/slack-install?orgId=${orgId}&orgLogin=reviewflow`,
      headers: await authenticatedHeaders(),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notAMember}`,
    );
  });

  it("refuses to start the slack login for an org the user is not in", async () => {
    const app = createApp({ orgMember: undefined });

    const response = await callApp(app, {
      method: "GET",
      url: `/app/slack-connect?orgId=${orgId}&orgLogin=reviewflow`,
      headers: await authenticatedHeaders(),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notAMember}`,
    );
  });

  it.each(["suspended", "deleted"] as const)(
    "refuses to start the slack install for an org whose installation is %s",
    async (orgStatus) => {
      const app = createApp({
        orgMember: { _id: `${orgId}_${userId}` },
        orgStatus,
      });

      const response = await callApp(app, {
        method: "GET",
        url: `/app/slack-install?orgId=${orgId}&orgLogin=reviewflow`,
        headers: await authenticatedHeaders(),
      });

      expect(response.location).toBe(
        `http://localhost:8081/?error=${notAMember}`,
      );
    },
  );

  it("redirects to slack when the user belongs to the org", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });

    const response = await callApp(app, {
      method: "GET",
      url: `/app/slack-install?orgId=${orgId}&orgLogin=reviewflow`,
      headers: await authenticatedHeaders(),
    });

    expect(response.location).toMatch(/^https:\/\/slack\.com\/oauth\/v2\//);
  });

  it("never links a slack workspace to an org the state points at without membership", async () => {
    const app = createApp({ orgMember: undefined });

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl("nonce-1"),
      headers: await authenticatedHeaders(nonceCookie("nonce-1")),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notAMember}`,
    );
    expect(partialUpdateOne).not.toHaveBeenCalled();
  });

  it("redirects to the login when there is no auth cookie", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });

    const response = await callApp(app, {
      method: "GET",
      url: `/app/slack-install?orgId=${orgId}&orgLogin=reviewflow`,
      headers: { "user-agent": userAgent, host: "localhost:3000" },
    });

    expect(response.location).toBe("/app/login");
  });
});

describe("state binding", () => {
  const notStartedHere = "slack-not-started-here";

  it("stores the nonce sent in the state in an httpOnly cookie", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });

    const response = await callApp(app, {
      method: "GET",
      url: `/app/slack-install?orgId=${orgId}&orgLogin=reviewflow`,
      headers: await authenticatedHeaders(),
    });

    const state = JSON.parse(
      new URL(response.location!).searchParams.get("state")!,
    ) as { nonce: string };
    const cookie = setCookies(response.headers).find((setCookie) =>
      setCookie.startsWith(`${slackOAuthNonceCookie.name}=`),
    );
    expect(state.nonce).toMatch(/^[\w-]{43}$/);
    expect(cookie).toContain(`${slackOAuthNonceCookie.name}=${state.nonce}`);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/app/slack-connect-response");
  });

  it("refuses a callback whose browser did not start the flow", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });
    const getToken = vi.spyOn(slackOAuth2Version2, "getToken");

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl("attacker-nonce"),
      headers: await authenticatedHeaders(),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
    expect(partialUpdateOne).not.toHaveBeenCalled();
  });

  it("refuses a callback whose state nonce differs from the cookie", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });
    const getToken = vi.spyOn(slackOAuth2Version2, "getToken");

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl("attacker-nonce"),
      headers: await authenticatedHeaders(nonceCookie("victim-nonce")),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("refuses a flow started by another user of the browser", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });
    const getToken = vi.spyOn(slackOAuth2Version2, "getToken");
    const cookieOfAnotherSession = `${slackOAuthNonceCookie.name}=${toNonceCookieValue("nonce-1", "session-of-another-user")}`;

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl("nonce-1"),
      headers: await authenticatedHeaders(cookieOfAnotherSession),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
    expect(getToken).not.toHaveBeenCalled();
  });

  it("refuses a state without nonce", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl(),
      headers: await authenticatedHeaders(nonceCookie("victim-nonce")),
    });

    expect(response.location).toBe(
      `http://localhost:8081/?error=${notStartedHere}`,
    );
  });

  it("exchanges the code when the nonce matches, and clears the cookie", async () => {
    const app = createApp({ orgMember: { _id: `${orgId}_${userId}` } });
    const getToken = vi
      .spyOn(slackOAuth2Version2, "getToken")
      .mockResolvedValue({
        token: { ok: false, error: "invalid_code" },
      } as any);

    const response = await callApp(app, {
      method: "GET",
      url: installCallbackUrl("nonce-1"),
      headers: await authenticatedHeaders(nonceCookie("nonce-1")),
    });

    expect(getToken).toHaveBeenCalledOnce();
    expect(response.location).toContain("error=slack-no-token");
    expect(
      setCookies(response.headers).some(
        (cookie) =>
          cookie.startsWith(`${slackOAuthNonceCookie.name}=;`) &&
          cookie.includes("Path=/app/slack-connect-response"),
      ),
    ).toBe(true);
  });
});

describe("installing slack on an org linked to a workspace", () => {
  const install = async (teamId: string) => {
    vi.spyOn(slackOAuth2Version2, "getToken").mockResolvedValue({
      token: {
        ok: true,
        team: { id: teamId, name: "team" },
        authed_user: { id: "U1" },
        access_token: "xoxb-new",
      },
    } as any);
    return callApp(createApp({ orgMember: { _id: `${orgId}_${userId}` } }), {
      method: "GET",
      url: installCallbackUrl("nonce-1"),
      headers: await authenticatedHeaders(nonceCookie("nonce-1")),
    });
  };

  it("stores the new token of the same workspace, whoever installs it", async () => {
    await install("T1");

    expect(callBotApiForJson).not.toHaveBeenCalled();
    expect(upsertSlackTeam).toHaveBeenCalledWith(
      expect.objectContaining({ _id: "T1", botAccessToken: "xoxb-new" }),
    );
    expect(callBotApiBestEffort).toHaveBeenCalledWith("/slack/org-installed", {
      orgId,
      orgLogin: "reviewflow",
    });
  });

  it.each([
    ["refuses a member", "member", 0],
    ["lets an owner", "admin", 1],
  ])("%s replace the workspace", async (_, role, updates) => {
    vi.mocked(callBotApiForJson).mockResolvedValue({ role });

    const response = await install("T2");

    expect(partialUpdateOne).toHaveBeenCalledTimes(updates);
    expect(upsertSlackTeam).toHaveBeenCalledTimes(updates);
    expect(response.location?.includes("error=slack-owner-required")).toBe(
      updates === 0,
    );
  });
});
