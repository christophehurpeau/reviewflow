import type { AuthSession } from "@reviewflow/core";
import type {
  AuthSessionSummary,
  AuthSessionsService,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { requireAuthenticatedUser } from "./requireAuth.ts";

const toAuthSessionSummary = (
  { _id, client, userAgent, created }: AuthSession,
  currentSessionId: string,
): AuthSessionSummary => ({
  _id,
  client,
  userAgent,
  createdAt: created,
  isCurrent: _id === currentSessionId,
});

/**
 * Ending a session refuses every later use of its token, but cannot revoke the
 * github access token inside it, which the server does not keep: revoking the
 * reviewflow grant on github does.
 */
export const createAuthSessionsService = ({
  mongoStores,
}: ResourcesContext): ServiceResource<
  AuthSessionsService,
  AuthenticatedWsUser
> => ({
  paramsSchemas: {
    operations: { revokeAuthSession: z.object({ sessionId: z.string() }) },
  },
  queries: {
    queryMyAuthSessions: (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      return mongoStores.authSessions.createQueryCollection({
        criteria: { userId: user.id },
        sort: { created: -1 },
        transformer: (session) => toAuthSessionSummary(session, user.sessionId),
      });
    },
  },
  operations: {
    revokeAuthSession: async ({ sessionId }, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      if (sessionId === user.sessionId) {
        throw new ResourcesServerError(
          "BAD_REQUEST",
          "Sign out to end the current session",
        );
      }
      // the owner is part of the filter: another user's session answers as an unknown one
      await mongoStores.authSessions.deleteByKey(sessionId, {
        userId: user.id,
      });
    },

    revokeOtherAuthSessions: async (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      await mongoStores.authSessions.deleteMany({
        userId: user.id,
        _id: { $ne: user.sessionId },
      });
    },
  },
});
