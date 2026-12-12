import { describe, expect, it, vi } from "vitest";
import type { MongoStores } from "@reviewflow/core";
import type { ServiceResource } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { withLiveSession } from "./liveSession.ts";

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "someone",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
};

const createResource = () => {
  const query = vi.fn(() => "query");
  const operation = vi.fn(() => Promise.resolve("done"));
  const resource = {
    queries: { queryThing: query },
    operations: { doThing: operation },
  } as unknown as ServiceResource<any, AuthenticatedWsUser>;
  return { resource, query, operation };
};

const storesWith = (sessionExists: boolean) => {
  const findByKey = vi.fn(() =>
    Promise.resolve(sessionExists ? { _id: "session-id" } : undefined),
  );
  return {
    findByKey,
    mongoStores: { authSessions: { findByKey } } as unknown as MongoStores,
  };
};

describe("withLiveSession", () => {
  it("runs queries and operations of a session that still exists", async () => {
    const { resource, query, operation } = createResource();
    const { mongoStores, findByKey } = storesWith(true);
    const guarded = withLiveSession(resource, mongoStores);

    await expect(guarded.queries.queryThing!({}, loggedInUser)).resolves.toBe(
      "query",
    );
    await expect(guarded.operations.doThing!({}, loggedInUser)).resolves.toBe(
      "done",
    );
    expect(findByKey).toHaveBeenCalledWith("session-id", { userId: 42 });
    expect(query).toHaveBeenCalledOnce();
    expect(operation).toHaveBeenCalledOnce();
  });

  it("refuses an open socket whose session ended since its handshake", async () => {
    const { resource, query, operation } = createResource();
    const guarded = withLiveSession(resource, storesWith(false).mongoStores);
    const unauthenticated = expect.objectContaining({
      code: "UNAUTHENTICATED",
    });

    await expect(guarded.queries.queryThing!({}, loggedInUser)).rejects.toEqual(
      unauthenticated,
    );
    await expect(guarded.operations.doThing!({}, loggedInUser)).rejects.toEqual(
      unauthenticated,
    );
    expect(query).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
  });

  it("leaves an anonymous call to the resource, which decides", async () => {
    const { resource, query } = createResource();
    const { mongoStores, findByKey } = storesWith(false);

    await withLiveSession(resource, mongoStores).queries.queryThing!(
      {},
      undefined,
    );

    expect(findByKey).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledOnce();
  });
});
