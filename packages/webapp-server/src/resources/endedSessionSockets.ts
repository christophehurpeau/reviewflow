import type { AuthSession, MongoStores } from "@reviewflow/core";
import { Logger } from "nightingale-logger";
import { isGrantStillValid } from "../auth/authCookie.ts";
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

/** github is asked about this many sessions at once */
const maxParallelGrantChecks = 5;

const findSessionsStillGranted = async (
  mongoStores: MongoStores,
  sessions: AuthSession[],
  accessTokenOf: (session: AuthSession) => string | undefined,
): Promise<AuthSession[]> => {
  const granted: AuthSession[] = [];
  for (
    let start = 0;
    start < sessions.length;
    start += maxParallelGrantChecks
  ) {
    const batch = sessions.slice(start, start + maxParallelGrantChecks);
    const answers = await Promise.all(
      batch.map((session) => {
        const accessToken = accessTokenOf(session);
        return accessToken === undefined
          ? Promise.resolve(false)
          : isGrantStillValid(mongoStores, session, accessToken);
      }),
    );
    granted.push(...batch.filter((_, index) => answers[index]));
  }
  return granted;
};

/**
 * Every query and operation checks its session (`withLiveSession`), but a
 * subscription opened before the session ended keeps receiving its updates:
 * its socket is closed as soon as the session is ended here (signed out,
 * revoked), and at the next check when it expired and was dropped by the ttl
 * index, or when github says its grant was revoked.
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

  const closeSockets = (isEnded: (user: AuthenticatedWsUser) => boolean) => {
    for (const [socket, user] of users) {
      if (!isEnded(user)) continue;
      users.delete(socket);
      socket.close(sessionEndedCloseCode, "Session ended");
    }
  };

  const unsubscribe = mongoStores.authSessions.subscribe((action) => {
    if (action.type !== "deleted") return;
    const endedKeys = new Set(
      action.prev.map(({ _id, userId }) => sessionKey(userId, _id)),
    );
    closeSockets((user) => endedKeys.has(sessionKey(user.id, user.sessionId)));
  });

  const check = async (): Promise<void> => {
    if (users.size === 0) return;
    const accessTokens = new Map(
      [...users.values()].map((user) => [
        sessionKey(user.id, user.sessionId),
        user.accessToken,
      ]),
    );
    const sessionIds = [
      ...new Set([...users.values()].map((u) => u.sessionId)),
    ];
    const liveSessions = await mongoStores.authSessions.findAll({
      _id: { $in: sessionIds },
    });
    const grantedSessions = await findSessionsStillGranted(
      mongoStores,
      liveSessions,
      ({ _id, userId }) => accessTokens.get(sessionKey(userId, _id)),
    );
    const checkedKeys = new Set(accessTokens.keys());
    const liveKeys = new Set(
      grantedSessions.map(({ _id, userId }) => sessionKey(userId, _id)),
    );

    // a socket opened during the check was not part of it
    closeSockets((user) => {
      const key = sessionKey(user.id, user.sessionId);
      return checkedKeys.has(key) && !liveKeys.has(key);
    });
  };

  let isChecking = false;
  const interval = setInterval(() => {
    if (isChecking) return;
    isChecking = true;
    check()
      .catch((error: unknown) => {
        logger.error("Could not check the sessions of open sockets", { error });
      })
      .finally(() => {
        isChecking = false;
      });
  }, intervalMs);
  interval.unref();

  return {
    check,
    stop: () => {
      clearInterval(interval);
      unsubscribe();
    },
  };
};
