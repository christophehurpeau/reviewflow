import { isPaidEnabled } from "@reviewflow/core";
import type { MongoStores } from "@reviewflow/core";
import {
  isOpenPullRequestsIn,
  openPullRequestsInValues,
} from "@reviewflow/modules";
import type { UserSummary, UsersService } from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { callBotApi } from "../botApi.ts";
import { isAdminUser, readAdminUserIds } from "./adminAuth.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { requireMergeByOrNull } from "./mergeBy.ts";
import { mergeBySchema } from "./paramsSchemas.ts";
import { requireAuthenticatedUser } from "./requireAuth.ts";
import { createSyncGate } from "./syncGate.ts";

type UserUpdate = Parameters<MongoStores["users"]["partialUpdateByKey"]>[1];

const updateOwnDocument = async (
  mongoStores: MongoStores,
  user: AuthenticatedWsUser,
  update: UserUpdate,
): Promise<void> => {
  const updated = await mongoStores.users.partialUpdateByKey(
    user.id,
    update,
    undefined,
    { allowNotFound: true },
  );
  if (!updated) {
    throw new ResourcesServerError(
      "NOT_FOUND",
      "Reviewflow does not know this user yet",
    );
  }
};

export const createUsersService = (
  { mongoStores }: ResourcesContext,
  adminUserIds: ReadonlySet<number> = readAdminUserIds(),
  syncGate = createSyncGate(),
): ServiceResource<UsersService, AuthenticatedWsUser> => ({
  paramsSchemas: {
    operations: {
      setMergeBy: z.object({ mergeBy: mergeBySchema }),
      setOpenPullRequestsIn: z.object({
        openPullRequestsIn: z.enum(openPullRequestsInValues),
      }),
    },
  },
  queries: {
    queryMe: (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      return mongoStores.users.createQuerySingleItem({
        criteria: { _id: user.id },
        transformer: (account): UserSummary => ({
          _id: account._id,
          login: account.login,
          installed: account.installationId != null,
          installationId: account.installationId,
          paidEnabled: isPaidEnabled(account),
          mergeBy: account.mergeBy,
          openPullRequestsIn: account.openPullRequestsIn,
        }),
      });
    },
  },
  operations: {
    getAuthenticatedUser: (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      return Promise.resolve({
        id: user.id,
        login: user.login,
        isAdmin: isAdminUser(adminUserIds, user),
      });
    },

    forceSync: async (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      const userInDb = await mongoStores.users.findByKey(user.id);
      if (!userInDb?.installationId) {
        throw new ResourcesServerError(
          "NOT_INSTALLED",
          "Reviewflow is not installed for this user",
        );
      }

      await syncGate({ accountId: user.id, key: `user:${user.id}` }, () =>
        callBotApi("/sync/user", { userId: user.id }),
      );
    },

    setMergeBy: async ({ mergeBy }, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      requireMergeByOrNull(mergeBy);

      await updateOwnDocument(
        mongoStores,
        user,
        mergeBy === null
          ? { $unset: { mergeBy: true } }
          : { $set: { mergeBy } },
      );
    },

    setOpenPullRequestsIn: async ({ openPullRequestsIn }, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      // the params come from the websocket: their type is not checked
      if (!isOpenPullRequestsIn(openPullRequestsIn)) {
        throw new ResourcesServerError(
          "BAD_REQUEST",
          "Unknown place to open pull requests in",
        );
      }

      await updateOwnDocument(mongoStores, user, {
        $set: { openPullRequestsIn },
      });
    },
  },
});
