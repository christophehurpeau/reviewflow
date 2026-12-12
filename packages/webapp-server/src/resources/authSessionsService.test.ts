import { describe, expect, it, vi } from "vitest";
import type { AuthSession, MongoStores } from "@reviewflow/core";
import { createAuthSessionsService } from "./authSessionsService.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "someone",
  accessToken: "gh-token",
  sessionId: "current-session",
  signedInAt: Date.now(),
};

const session = (overrides: Partial<AuthSession>): AuthSession => ({
  _id: "other-session",
  userId: 42,
  client: "browser",
  userAgent: "Mozilla/5.0",
  expiresAt: new Date("2026-12-20"),
  githubTokenCheckedAt: new Date("2026-12-10"),
  created: new Date("2026-12-10"),
  updated: new Date("2026-12-10"),
  ...overrides,
});

const createStores = () => {
  const authSessions = {
    createQueryCollection: vi.fn(() => "query"),
    deleteByKey: vi.fn(() => Promise.resolve()),
    deleteMany: vi.fn(() => Promise.resolve()),
  };
  return {
    authSessions,
    service: createAuthSessionsService({
      mongoStores: { authSessions } as unknown as MongoStores,
    }),
  };
};

const unauthenticated = expect.objectContaining({ code: "UNAUTHENTICATED" });

describe("queryMyAuthSessions", () => {
  it("lists the user's sessions, newest first, marking the current one", () => {
    const { authSessions, service } = createStores();

    service.queries.queryMyAuthSessions({}, loggedInUser);

    const [{ criteria, sort, transformer }] = authSessions.createQueryCollection
      .mock.calls[0] as unknown as [
      {
        criteria: unknown;
        sort: unknown;
        transformer: (session: AuthSession) => unknown;
      },
    ];
    expect(criteria).toEqual({ userId: 42 });
    expect(sort).toEqual({ created: -1 });
    expect(transformer(session({ _id: "current-session" }))).toEqual({
      _id: "current-session",
      client: "browser",
      userAgent: "Mozilla/5.0",
      createdAt: new Date("2026-12-10"),
      isCurrent: true,
    });
    expect(
      transformer(session({ client: "editor", userAgent: undefined })),
    ).toMatchObject({ client: "editor", isCurrent: false });
  });

  it("requires a session", () => {
    const { service } = createStores();

    expect(() => service.queries.queryMyAuthSessions({}, undefined)).toThrow(
      unauthenticated,
    );
  });
});

describe("revokeAuthSession", () => {
  it("deletes only a session of the user", async () => {
    const { authSessions, service } = createStores();

    await service.operations.revokeAuthSession(
      { sessionId: "other-session" },
      loggedInUser,
    );

    expect(authSessions.deleteByKey).toHaveBeenCalledWith("other-session", {
      userId: 42,
    });
  });

  it("leaves the current session to signing out, which also revokes its github token", async () => {
    const { authSessions, service } = createStores();

    await expect(
      service.operations.revokeAuthSession(
        { sessionId: "current-session" },
        loggedInUser,
      ),
    ).rejects.toEqual(expect.objectContaining({ code: "BAD_REQUEST" }));
    expect(authSessions.deleteByKey).not.toHaveBeenCalled();
  });

  it("requires a session", async () => {
    const { service } = createStores();

    await expect(
      service.operations.revokeAuthSession(
        { sessionId: "other-session" },
        undefined,
      ),
    ).rejects.toEqual(unauthenticated);
  });
});

describe("revokeOtherAuthSessions", () => {
  it("deletes every session of the user but the current one", async () => {
    const { authSessions, service } = createStores();

    await service.operations.revokeOtherAuthSessions({}, loggedInUser);

    expect(authSessions.deleteMany).toHaveBeenCalledWith({
      userId: 42,
      _id: { $ne: "current-session" },
    });
  });
});
