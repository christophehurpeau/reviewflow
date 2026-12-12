import type { MongoStores } from "@reviewflow/core";
import { Logger } from "nightingale-logger";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

const logger = new Logger("reviewflow:webapp-server:ended-session-sockets");

const checkIntervalMs = 60_000;

/** a close code of the private range: the client reconnects, signed out */
export const sessionEndedCloseCode = 4001;

export interface SessionSocket {
  close: (code: number, reason: string) => void;
  once: (event: "close", listener: () => void) => unknown;
}

export interface SessionSocketServer {
  on: (
    event: "connection",
    // liwi emits the user its upgrade resolved in place of the request
    listener: (socket: SessionSocket, authenticatedUser: unknown) => void,
  ) => unknown;
}

const sessionKey = (userId: number, sessionId: string): string =>
  `${userId}:${sessionId}`;

/**
 * Every query and operation checks its session (`withLiveSession`), but a
 * subscription opened before the session ended keeps receiving its updates:
 * its socket is closed once the session is gone (signed out, revoked, its
 * github grant revoked, or expired and dropped by the ttl index).
 */
export const closeEndedSessionSockets = (
  wss: SessionSocketServer,
  mongoStores: MongoStores,
  intervalMs: number = checkIntervalMs,
): { check: () => Promise<void>; stop: () => void } => {
  const users = new Map<SessionSocket, AuthenticatedWsUser>();

  wss.on("connection", (socket, authenticatedUser) => {
    if (!authenticatedUser) return;
    users.set(socket, authenticatedUser as AuthenticatedWsUser);
    socket.once("close", () => users.delete(socket));
  });

  const check = async (): Promise<void> => {
    if (users.size === 0) return;
    const sessionIds = [
      ...new Set([...users.values()].map((u) => u.sessionId)),
    ];
    const liveSessions = await mongoStores.authSessions.findAll({
      _id: { $in: sessionIds },
    });
    const liveKeys = new Set(
      liveSessions.map(({ _id, userId }) => sessionKey(userId, _id)),
    );

    for (const [socket, user] of users) {
      if (!liveKeys.has(sessionKey(user.id, user.sessionId))) {
        users.delete(socket);
        socket.close(sessionEndedCloseCode, "Session ended");
      }
    }
  };

  const interval = setInterval(() => {
    check().catch((error: unknown) => {
      logger.error("Could not check the sessions of open sockets", { error });
    });
  }, intervalMs);
  interval.unref();

  return {
    check,
    stop: () => {
      clearInterval(interval);
    },
  };
};
