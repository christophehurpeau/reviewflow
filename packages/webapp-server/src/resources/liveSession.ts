import type { MongoStores } from "@reviewflow/core";
import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerError } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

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

type Handler = (
  params: unknown,
  loggedInUser: AuthenticatedWsUser | undefined,
) => unknown;

const guardHandlers = (
  mongoStores: MongoStores,
  handlers: Record<string, Handler>,
): Record<string, Handler> =>
  Object.fromEntries(
    Object.entries(handlers).map(([key, handler]) => [
      key,
      async (params: unknown, loggedInUser?: AuthenticatedWsUser) => {
        await requireLiveSession(mongoStores, loggedInUser);
        return handler(params, loggedInUser);
      },
    ]),
  );

/**
 * The websocket is authenticated once, at the handshake: a session ended since
 * (signed out, revoked from another one, github grant revoked) would otherwise
 * keep querying and operating for as long as its socket stays open.
 *
 * A subscription opened before the session ended keeps receiving its updates:
 * liwi gives no handle on the sockets to close them.
 */
export const withLiveSession = <
  Resource extends ServiceResource<any, AuthenticatedWsUser>,
>(
  resource: Resource,
  mongoStores: MongoStores,
): Resource => ({
  ...resource,
  queries: guardHandlers(mongoStores, resource.queries),
  operations: guardHandlers(mongoStores, resource.operations),
});
