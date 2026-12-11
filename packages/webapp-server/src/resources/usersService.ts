import { isPaidEnabled } from "@reviewflow/core";
import type { MergeBy, UserSummary, UsersService } from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { callBotApi } from "../botApi.ts";
import { isAdminUser, readAdminUserIds } from "./adminAuth.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { requireAuthenticatedUser } from "./requireAuth.ts";

const isMergeBy = (value: unknown): value is MergeBy =>
  value === "reviewflow" || value === "self";

export const createUsersService = (
  { mongoStores }: ResourcesContext,
  adminUserIds: ReadonlySet<number> = readAdminUserIds(),
): ServiceResource<UsersService, AuthenticatedWsUser> => ({
  queries: {
    queryMe: (params, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      return mongoStores.users.createQuerySingleItem({
        criteria: { _id: user.id },
        transformer: (account): UserSummary => ({
          _id: account._id,
          login: account.login,
          installed: account.installationId != null,
          paidEnabled: isPaidEnabled(account),
          mergeBy: account.mergeBy,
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

      await callBotApi("/sync/user", { userId: user.id });
    },

    setMergeBy: async ({ mergeBy }, loggedInUser) => {
      const user = requireAuthenticatedUser(loggedInUser);
      if (mergeBy !== null && !isMergeBy(mergeBy)) {
        throw new ResourcesServerError("BAD_REQUEST", "Unknown merge setting");
      }

      const updated = await mongoStores.users.partialUpdateByKey(
        user.id,
        mergeBy === null
          ? { $unset: { mergeBy: true } }
          : { $set: { mergeBy } },
        undefined,
        { allowNotFound: true },
      );
      if (!updated) {
        throw new ResourcesServerError(
          "NOT_FOUND",
          "Reviewflow does not know this user yet",
        );
      }
    },
  },
});
