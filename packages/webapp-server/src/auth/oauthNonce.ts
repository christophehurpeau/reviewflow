import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import { secureCookie } from "./authCookie.ts";

/**
 * Binds an oauth `state` to the browser that started the flow. Without it,
 * anyone holding an unused authorization code for one of our client ids can
 * send a signed-in user to the callback with that code and a crafted state,
 * and have the attacker's identity linked to the victim's session (RFC 6749
 * section 10.12).
 */
export interface OAuthNonceCookie {
  name: string;
  /** the callback route, so the nonce is sent nowhere else */
  path: string;
}

const nonceTtlMs = 10 * 60 * 1000;

const cookieOptions = ({ path }: OAuthNonceCookie): CookieOptions => ({
  httpOnly: true,
  secure: secureCookie,
  sameSite: "lax",
  path,
});

/**
 * With a session, the nonce is worth nothing to the next user signing in on the
 * same browser: they would otherwise complete the flow someone else started.
 */
export const toNonceCookieValue = (nonce: string, sessionId?: string): string =>
  sessionId === undefined
    ? nonce
    : `${nonce}.${createHash("sha256").update(sessionId).digest("base64url")}`;

/** `sessionId`: of the user starting the flow, when it needs one signed in */
export const createOAuthNonce = (
  res: Response,
  cookie: OAuthNonceCookie,
  sessionId?: string,
): string => {
  const nonce = randomBytes(32).toString("base64url");
  res.cookie(cookie.name, toNonceCookieValue(nonce, sessionId), {
    ...cookieOptions(cookie),
    maxAge: nonceTtlMs,
  });
  return nonce;
};

const isSameNonce = (expected: unknown, received: unknown): boolean => {
  if (typeof expected !== "string" || typeof received !== "string") {
    return false;
  }
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  return (
    expectedBuffer.length > 0 &&
    expectedBuffer.length === receivedBuffer.length &&
    timingSafeEqual(expectedBuffer, receivedBuffer)
  );
};

/** Single use: the cookie is cleared whether the nonce matches or not. */
export const consumeOAuthNonce = (
  req: Request,
  res: Response,
  cookie: OAuthNonceCookie,
  receivedNonce: unknown,
  sessionId?: string,
): boolean => {
  const expectedNonce: unknown = req.cookies?.[cookie.name];
  res.clearCookie(cookie.name, cookieOptions(cookie));
  return isSameNonce(
    expectedNonce,
    typeof receivedNonce === "string"
      ? toNonceCookieValue(receivedNonce, sessionId)
      : undefined,
  );
};
