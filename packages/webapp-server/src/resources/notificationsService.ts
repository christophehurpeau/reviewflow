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
import type { ResourcesContext } from "../ResourcesContext.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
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
});

/** the feed follows the settings too: one changed in another tab applies at once */
const withSettingsChanges = (
  { mongoStores }: ResourcesContext,
  scopes: MembershipScopes,
): MembershipScopes => ({
  watch: (user, onChange) => {
    const unwatchMemberships = scopes.watch(user, onChange);
    const unsubscribeSettings = mongoStores.userDmSettings.subscribe(onChange);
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
