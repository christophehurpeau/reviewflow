import { promisify } from "node:util";
import type { AuthSession, MongoStores } from "@reviewflow/core";
import jsonwebtoken from "jsonwebtoken";
import { isGithubTokenGranted, revokeGithubToken } from "./githubToken.ts";

if (!process.env.AUTH_SECRET_KEY) {
  throw new Error("Missing env variable: AUTH_SECRET_KEY");
}

const authSecretKey: string = process.env.AUTH_SECRET_KEY;

const signPromisified: any = promisify(jsonwebtoken.sign);
const verifyPromisified: any = promisify(jsonwebtoken.verify);

export const authCookieName = "auth_gh";

export const secureCookie =
  !!process.env.SECURE_COOKIE && process.env.SECURE_COOKIE !== "false";

const tokenTtlSeconds = 10 * 24 * 60 * 60;

/**
 * How long github's answer on the access token is trusted: revoking the
 * reviewflow grant on github ends the session within this delay.
 */
export const githubTokenCheckIntervalMs = 60 * 60 * 1000;

export interface AuthInfo {
  id: number;
  login: string;
  accessToken: string;
  time: number;
}

export interface SessionAuthInfo extends AuthInfo {
  /** the `jti` of the token, which is the key of its `authSessions` document */
  sessionId: string;
}

/**
 * The cookie is pinned to the user agent, but `jsonwebtoken` skips the audience
 * check when the option is falsy: without a placeholder, a stolen cookie
 * replayed with no user agent header would bypass the pinning entirely.
 */
const audienceFor = (userAgent: string | undefined): string =>
  userAgent || "reviewflow:no-user-agent";

/**
 * The user agent an editor extension sends on the websocket handshake, and the
 * audience its token is signed for. A non-browser client has no user agent of
 * its own to be pinned to, so the pinning is a constant here — which it already
 * effectively was: anyone replaying a stolen token sends whichever user agent
 * they like.
 */
export const vscodeUserAgent = "reviewflow:vscode";

/**
 * Every token is backed by a session: the signature proves who issued it, the
 * session that it was not ended since (sign out, grant revoked on github).
 */
export const signAuthToken = async (
  mongoStores: MongoStores,
  authInfo: AuthInfo,
  audience: string,
): Promise<string> => {
  const now = Date.now();
  const isEditor = audience === vscodeUserAgent;
  const session = await mongoStores.authSessions.insertOne({
    userId: authInfo.id,
    client: isEditor ? "editor" : "browser",
    userAgent: isEditor ? undefined : audience,
    expiresAt: new Date(now + tokenTtlSeconds * 1000),
    githubTokenCheckedAt: new Date(now),
  });
  return signPromisified(
    {
      id: authInfo.id,
      login: authInfo.login,
      accessToken: authInfo.accessToken,
      time: authInfo.time,
    } satisfies AuthInfo,
    authSecretKey,
    {
      algorithm: "HS512",
      audience,
      expiresIn: tokenTtlSeconds,
      jwtid: session._id,
    },
  );
};

export const signAuthCookie = (
  mongoStores: MongoStores,
  authInfo: AuthInfo,
  userAgent: string | undefined,
): Promise<string> =>
  signAuthToken(mongoStores, authInfo, audienceFor(userAgent));

/** signature, audience and expiry only: whether its session still exists is not checked */
const readAuthToken = async (
  token: string,
  userAgent: string | undefined,
): Promise<SessionAuthInfo | undefined> => {
  try {
    const payload = (await verifyPromisified(token, authSecretKey, {
      algorithm: "HS512",
      audience: audienceFor(userAgent),
    })) as AuthInfo & { jti?: unknown };
    // a token signed before sessions existed has no jti, and cannot be ended
    if (!payload.id || typeof payload.jti !== "string") return undefined;
    return {
      id: payload.id,
      login: payload.login,
      accessToken: payload.accessToken,
      time: payload.time,
      sessionId: payload.jti,
    };
  } catch {
    return undefined;
  }
};

/** asks github when it was last asked over `githubTokenCheckIntervalMs` ago */
export const isGrantStillValid = async (
  mongoStores: MongoStores,
  session: AuthSession,
  accessToken: string,
): Promise<boolean> => {
  const now = Date.now();
  if (
    now - session.githubTokenCheckedAt.getTime() <
    githubTokenCheckIntervalMs
  ) {
    return true;
  }

  const granted = await isGithubTokenGranted(accessToken);
  if (granted === false) {
    await mongoStores.authSessions.deleteByKey(session._id);
    return false;
  }
  // github could not tell: asked again on the next use rather than signing
  // everyone out while it is down
  if (granted) {
    await mongoStores.authSessions.partialUpdateByKey(session._id, {
      $set: { githubTokenCheckedAt: new Date(now) },
    });
  }
  return true;
};

export const verifyAuthCookie = async (
  mongoStores: MongoStores,
  token: string,
  userAgent: string | undefined,
): Promise<SessionAuthInfo | undefined> => {
  const authInfo = await readAuthToken(token, userAgent);
  if (!authInfo) return undefined;

  const session = await mongoStores.authSessions.findByKey(authInfo.sessionId, {
    userId: authInfo.id,
  });
  if (!session) return undefined;

  if (!(await isGrantStillValid(mongoStores, session, authInfo.accessToken))) {
    return undefined;
  }
  return authInfo;
};

interface EndAuthSessionOptions {
  /** the github token of the session replacing this one, which must survive */
  keepGithubToken?: string;
}

/**
 * Ends the session of this token for every copy of it, and revokes the github
 * access token it carries, which would otherwise stay usable by whoever read
 * it out of the jwt.
 */
export const endAuthSession = async (
  mongoStores: MongoStores,
  token: string,
  userAgent: string | undefined,
  { keepGithubToken }: EndAuthSessionOptions = {},
): Promise<void> => {
  const authInfo = await readAuthToken(token, userAgent);
  if (!authInfo) return;

  // ended already: its github token was revoked then, and a token replayed
  // must not spend the calls github allows to the app
  const session = await mongoStores.authSessions.findByKey(authInfo.sessionId, {
    userId: authInfo.id,
  });
  if (!session) return;

  await mongoStores.authSessions.deleteByKey(session._id, {
    userId: authInfo.id,
  });
  if (authInfo.accessToken !== keepGithubToken) {
    await revokeGithubToken(authInfo.accessToken);
  }
};
