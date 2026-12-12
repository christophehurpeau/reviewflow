import type { MongoStores } from "@reviewflow/core";
import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerError } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { guardResource } from "./guardResource.ts";

const requireLiveSession = async (
  mongoStores: MongoStores,
  loggedInUser: AuthenticatedWsUser | undefined,
): Promise<void> => {
  if (!loggedInUser) return;
  const session = await mongoStores.authSessions.findByKey(
    loggedInUser.sessionId,
    { userId: loggedInUser.id },
  );
  if (!session) {
    throw new ResourcesServerError("UNAUTHENTICATED", "Session ended");
  }
};

/**
 * The websocket is authenticated once, at the handshake: a session ended since
 * (signed out, revoked from another one, github grant revoked, expired and
 * dropped by the ttl index) would otherwise keep querying and operating for as
 * long as its socket stays open.
 *
 * A subscription opened before the session ended is not a new query: its
 * socket is closed by `closeEndedSessionSockets`.
 */
export const withLiveSession = <
  Resource extends ServiceResource<any, AuthenticatedWsUser>,
>(
  resource: Resource,
  mongoStores: MongoStores,
): Resource =>
  guardResource(resource, (params, loggedInUser) =>
    requireLiveSession(mongoStores, loggedInUser),
  );
