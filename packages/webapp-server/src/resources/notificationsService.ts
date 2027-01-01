import { buildNotificationsCriteria } from "@reviewflow/core";
import type {
  AccountFeed,
  MongoStores,
  Notification,
  UserDmSettings,
} from "@reviewflow/core";
import {
  defaultDmSettings,
  messageCategories,
  parseNotificationType,
  parseNotificationsFilter,
} from "@reviewflow/modules";
import type {
  NotificationSummary,
  NotificationsService,
} from "@reviewflow/modules";
import type { ServiceResource } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { githubIdSchema } from "./paramsSchemas.ts";
import { requireAccounts } from "./requireAuth.ts";
import { createScopedQuery, toScopeOrUndefined } from "./scopedQuery.ts";

const notificationsLimit = 100;

const resolveAccountFeeds = async (
  mongoStores: MongoStores,
  user: AuthenticatedWsUser,
  selectedAccountId: number | null,
): Promise<AccountFeed[]> => {
  const { accounts } = await requireAccounts(
    mongoStores,
    selectedAccountId,
    user,
  );
  const accountIds = accounts.map(({ accountId }) => accountId);
  const [accountsOptions, usersSettings] = await Promise.all([
    mongoStores.accountOptions.findAll({ _id: { $in: accountIds } }),
    mongoStores.userDmSettings.findAll({
      userId: user.id,
      orgId: { $in: accountIds },
    }),
  ]);

  return accountIds.map((accountId) => {
    const accountOptions = accountsOptions.find(({ _id }) => _id === accountId);
    const userSettings = usersSettings.find(({ orgId }) => orgId === accountId);
    const settings: UserDmSettings["settings"] = {
      ...defaultDmSettings,
      ...accountOptions?.options.defaultDmSettings,
      ...userSettings?.feedSettings,
    };
    return {
      accountId,
      hiddenCategories: messageCategories.filter(
        (category) => !settings[category],
      ),
      silentTeamIds: userSettings?.feedSilentTeamIds ?? [],
    };
  });
};

const toNotificationSummary = (
  notification: Notification,
): NotificationSummary => ({
  _id: notification._id,
  status: notification.status,
  orgLogin: notification.account.login,
  repoName: notification.repo.name,
  number: notification.pr.number,
  title: notification.pr.title,
  prId: notification.pr.id ?? null,
  requestedByLogin: notification.requestedBy?.login ?? null,
  isTeamRequest: notification.teamIds.length > 0,
  notifiedAt: notification.notifiedAt,
  doneReason: notification.doneReason ?? null,
  viewerReviewProgress: notification.reviewProgress ?? "none",
  viewerCanDecline: notification.canDecline ?? false,
});

type DmSettingsAction = Parameters<
  Parameters<MongoStores["userDmSettings"]["subscribe"]>[0]
>[0];

/** the key of a document, `<orgId>_<userId>`, is all a deletion relayed tells */
const isConcernedBy = (action: DmSettingsAction, userId: number): boolean => {
  switch (action.type) {
    case "inserted":
      return action.next.some((settings) => settings.userId === userId);
    case "deleted":
      return action.prev.some((settings) => settings.userId === userId);
    case "updated":
      return action.changes.some(([, settings]) => settings.userId === userId);
    case "changed":
      return action.keys.some((key) => String(key).endsWith(`_${userId}`));
    case "resync":
    default:
      return true;
  }
};

/** the feed follows the settings too: one changed in another tab applies at once */
const withSettingsChanges = (
  { mongoStores }: ResourcesContext,
  scopes: MembershipScopes,
): MembershipScopes => ({
  watch: (user, onChange) => {
    const unwatchMemberships = scopes.watch(user, onChange);
    const unsubscribeSettings = mongoStores.userDmSettings.subscribe(
      (action) => {
        if (isConcernedBy(action, user.id)) onChange();
      },
    );
    return () => {
      unwatchMemberships();
      unsubscribeSettings();
    };
  },
});

export const createNotificationsService = (
  context: ResourcesContext,
  scopes: MembershipScopes,
): ServiceResource<NotificationsService, AuthenticatedWsUser> => {
  const { mongoStores } = context;
  const feedScopes = withSettingsChanges(context, scopes);

  return {
    paramsSchemas: {
      queries: {
        queryMyNotifications: z.object({
          filter: z.enum(["all", "todo"]),
          accountId: githubIdSchema.optional(),
          type: z.enum(["review", "team-review"]).optional(),
        }),
      },
    },
    queries: {
      queryMyNotifications: async (
        { filter, accountId = null, type },
        loggedInUser,
      ) => {
        const { user } = await requireAccounts(
          mongoStores,
          accountId,
          loggedInUser,
        );

        return createScopedQuery({
          user,
          scopes: feedScopes,
          resolveScope: () =>
            toScopeOrUndefined(() =>
              resolveAccountFeeds(mongoStores, user, accountId),
            ),
          createQuery: (feeds) =>
            mongoStores.notifications.createQueryCollection({
              criteria: buildNotificationsCriteria(
                user.id,
                parseNotificationsFilter(filter),
                feeds ?? [],
                parseNotificationType(type),
              ),
              sort: { notifiedAt: -1 },
              limit: notificationsLimit,
              transformer: toNotificationSummary,
            }),
        });
      },
    },
    operations: {},
  };
};
