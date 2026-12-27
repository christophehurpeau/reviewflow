import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthSession, MongoStores } from "@reviewflow/core";
import { isGithubTokenGranted } from "../auth/githubToken.ts";
import type {
  SessionSocket,
  SessionSocketServer,
} from "./endedSessionSockets.ts";
import {
  closeEndedSessionSockets,
  sessionEndedCloseCode,
} from "./endedSessionSockets.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

const userWith = (id: number, sessionId: string): AuthenticatedWsUser => ({
  id,
  login: `user-${id}`,
  accessToken: "gh-token",
  sessionId,
  signedInAt: Date.now(),
});

const createSocket = () => {
  const closeListeners: (() => void)[] = [];
  const socket = {
    close: vi.fn(),
    once: (event: "close", listener: () => void) => {
      closeListeners.push(listener);
    },
  } satisfies SessionSocket;
  const emitClose = () => {
    closeListeners.forEach((listener) => {
      listener();
    });
  };
  return { socket, emitClose };
};

const createServer = () => {
  let onConnection:
    | ((socket: SessionSocket, authenticatedUser: unknown) => void)
    | undefined;
  const wss: SessionSocketServer = {
    on: (event, listener) => {
      onConnection = listener;
    },
  };
  const connect = (socket: SessionSocket, user: AuthenticatedWsUser | null) => {
    onConnection!(socket, user);
  };
  return { wss, connect };
};

type SessionsListener = Parameters<MongoStores["authSessions"]["subscribe"]>[0];

const storesWith = (
  sessions: (Partial<AuthSession> & Pick<AuthSession, "_id" | "userId">)[],
) => {
  const listeners = new Set<SessionsListener>();
  const findAll = vi.fn(({ _id }: { _id: { $in: string[] } }) =>
    Promise.resolve(
      sessions
        .filter((session) => _id.$in.includes(session._id))
        .map((session) => ({ githubTokenCheckedAt: new Date(), ...session })),
    ),
  );
  const deleteByKey = vi.fn(() => Promise.resolve());
  return {
    findAll,
    deleteByKey,
    listeners,
    emitDeleted: (session: Pick<AuthSession, "_id" | "userId">) => {
      listeners.forEach((listener) =>
        listener({ type: "deleted", prev: [session as AuthSession] }),
      );
    },
    mongoStores: {
      authSessions: {
        findAll,
        deleteByKey,
        subscribe: (listener: SessionsListener) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    } as unknown as MongoStores,
  };
};

vi.mock("../auth/githubToken.ts", () => ({
  isGithubTokenGranted: vi.fn(),
  revokeGithubToken: vi.fn(),
}));

let stop: (() => void) | undefined;
afterEach(() => stop?.());

describe("closeEndedSessionSockets", () => {
  it("closes the socket of an ended session and keeps the live ones", async () => {
    const { wss, connect } = createServer();
    const { mongoStores, findAll } = storesWith([{ _id: "live", userId: 1 }]);
    const watcher = closeEndedSessionSockets(wss, mongoStores);
    stop = watcher.stop;
    const live = createSocket();
    const ended = createSocket();
    connect(live.socket, userWith(1, "live"));
    connect(ended.socket, userWith(2, "ended"));

    await watcher.check();

    expect(findAll).toHaveBeenCalledWith({ _id: { $in: ["live", "ended"] } });
    expect(live.socket.close).not.toHaveBeenCalled();
    expect(ended.socket.close).toHaveBeenCalledWith(
      sessionEndedCloseCode,
      "Session ended",
    );
  });

  it("closes a socket whose session id belongs to another user", async () => {
    const { wss, connect } = createServer();
    const watcher = closeEndedSessionSockets(
      wss,
      storesWith([{ _id: "session", userId: 1 }]).mongoStores,
    );
    stop = watcher.stop;
    const { socket } = createSocket();
    connect(socket, userWith(2, "session"));

    await watcher.check();

    expect(socket.close).toHaveBeenCalledOnce();
  });

  it("closes at once the sockets of a session revoked", () => {
    const { wss, connect } = createServer();
    const { mongoStores, emitDeleted, listeners } = storesWith([]);
    const watcher = closeEndedSessionSockets(wss, mongoStores);
    const revoked = createSocket();
    const other = createSocket();
    connect(revoked.socket, userWith(1, "revoked"));
    connect(other.socket, userWith(1, "other"));

    emitDeleted({ _id: "revoked", userId: 1 });

    expect(revoked.socket.close).toHaveBeenCalledOnce();
    expect(other.socket.close).not.toHaveBeenCalled();
    watcher.stop();
    expect(listeners.size).toBe(0);
  });

  it.each([
    ["closes the socket", false, 1],
    ["keeps the socket", undefined, 0],
  ])(
    "%s when github last checked long ago answers %s for the grant",
    async (_, granted, closed) => {
      vi.mocked(isGithubTokenGranted).mockResolvedValue(granted);
      const { wss, connect } = createServer();
      const { mongoStores, deleteByKey } = storesWith([
        { _id: "session", userId: 1, githubTokenCheckedAt: new Date(0) },
      ]);
      const watcher = closeEndedSessionSockets(wss, mongoStores);
      stop = watcher.stop;
      const { socket } = createSocket();
      connect(socket, userWith(1, "session"));

      await watcher.check();

      expect(isGithubTokenGranted).toHaveBeenCalledWith("gh-token");
      expect(socket.close).toHaveBeenCalledTimes(closed);
      expect(deleteByKey).toHaveBeenCalledTimes(closed);
    },
  );

  it("forgets closed and anonymous sockets", async () => {
    const { wss, connect } = createServer();
    const { mongoStores, findAll } = storesWith([]);
    const watcher = closeEndedSessionSockets(wss, mongoStores);
    stop = watcher.stop;
    const closed = createSocket();
    connect(closed.socket, userWith(1, "session"));
    connect(createSocket().socket, null);
    closed.emitClose();

    await watcher.check();

    expect(findAll).not.toHaveBeenCalled();
    expect(closed.socket.close).not.toHaveBeenCalled();
  });
});
