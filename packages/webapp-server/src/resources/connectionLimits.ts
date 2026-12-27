import type http from "node:http";
import type { Express, Request } from "express";
import type { CreateWsServerOptions } from "liwi-resources-websocket-server";
import { Logger } from "nightingale-logger";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createSubscriptionSlots } from "./subscriptionLimits.ts";

const logger = new Logger("reviewflow:webapp-server:connectionLimits");

/** of each connection, past which a request is refused or the socket closed */
export const messageLimits = {
  /**
   * The largest messages are pull request edits: GitHub refuses a body over
   * 65 536 characters, which leaves room for a review with many comments.
   */
  maxPayload: 1024 * 1024,
  /**
   * The largest page, the pull requests board, holds 9. Those `subscriptionLimits`
   * turned into a single fetch count here too.
   */
  maxSubscriptions: 50,
  /**
   * A reconnection sends every subscription again, and opening a pull request
   * takes under 10 operations: only a client asking in a loop goes past it.
   */
  rateLimit: { maxMessages: 200, intervalMs: 10_000 },
  /** the largest answers are diffs, which GitHub refuses past 20,000 lines */
  maxBufferedAmount: 16 * 1024 * 1024,
} satisfies CreateWsServerOptions;

/** each tab, and each editor window, holds one connection */
const MAX_CONNECTIONS_PER_USER = 30;
/** signed out, only the landing page holds one */
const MAX_ANONYMOUS_CONNECTIONS = 200;
const MAX_ANONYMOUS_CONNECTIONS_PER_IP = 20;

export interface ConnectionLimits {
  maxPerUser: number;
  maxAnonymous: number;
  maxAnonymousPerIp: number;
}

/**
 * Without TRUST_PROXY every visitor may have the reverse proxy's ip: a limit
 * per ip would then be shared by all of them.
 */
export const getConnectionLimits = (
  env: NodeJS.ProcessEnv = process.env,
): ConnectionLimits => ({
  maxPerUser: MAX_CONNECTIONS_PER_USER,
  maxAnonymous: MAX_ANONYMOUS_CONNECTIONS,
  maxAnonymousPerIp: env.TRUST_PROXY
    ? MAX_ANONYMOUS_CONNECTIONS_PER_IP
    : MAX_ANONYMOUS_CONNECTIONS,
});

/** `req.ip`, for an upgrade: express does not see those requests */
export const getUpgradeIp = (
  app: Express,
  { headers, socket }: http.IncomingMessage,
): string | undefined => {
  const request = Object.create(app.request, {
    headers: { value: headers },
    socket: { value: socket },
  }) as Request;
  return request.ip;
};

type AuthenticateUpgrade = (
  request: http.IncomingMessage,
) => Promise<AuthenticatedWsUser | null>;

export interface LimitConnectionsOptions {
  authenticate: AuthenticateUpgrade;
  getIp: (request: http.IncomingMessage) => string | undefined;
  limits: ConnectionLimits;
}

/**
 * Signed-in and anonymous connections are counted apart, so anonymous ones
 * cannot keep signed-in users out. Past a limit the socket is destroyed, which
 * ends its upgrade: the client retries with a backoff.
 */
export const limitConnections = ({
  authenticate,
  getIp,
  limits,
}: LimitConnectionsOptions): AuthenticateUpgrade => {
  const userSlots = createSubscriptionSlots({
    maxTotal: Infinity,
    maxPerUser: limits.maxPerUser,
  });
  const anonymousSlots = createSubscriptionSlots({
    maxTotal: limits.maxAnonymous,
    maxPerUser: limits.maxAnonymousPerIp,
  });

  const authenticateOrAnonymous: AuthenticateUpgrade = async (request) => {
    try {
      return await authenticate(request);
    } catch (error: unknown) {
      logger.error("Could not authenticate a websocket", { error });
      return null;
    }
  };

  return async (request) => {
    const user = await authenticateOrAnonymous(request);
    const { socket } = request;
    // its "close" event is past: a slot would never be released
    if (socket.destroyed) return null;

    const slot = user
      ? userSlots.acquire(String(user.id))
      : anonymousSlots.acquire(getIp(request) ?? "unknown");
    if ("limitReached" in slot) {
      logger.warn("Connection limit reached", {
        userId: user?.id,
        limitReached: slot.limitReached,
      });
      socket.destroy();
      return null;
    }
    socket.once("close", slot.release);
    return user;
  };
};
