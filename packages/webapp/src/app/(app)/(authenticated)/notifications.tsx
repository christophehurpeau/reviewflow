import type { QueryMyNotificationsParams } from "@reviewflow/modules";
import {
  parseNotificationType,
  parseNotificationsFilter,
} from "@reviewflow/modules";
import { useRecordDoneAction } from "@reviewflow/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { NotificationsScreen } from "#/sections/notifications/NotificationsScreen.tsx";
import { buildPrAccounts } from "#/sections/prs/prAccounts.ts";
import { useNotificationsWithDoneActions } from "#/sections/prs/useDoneActions.ts";
import { useRowDialog } from "#/sections/prs/useRowDialog.tsx";
import { usePullRequestOpener } from "#/sections/pull-request/usePullRequestOpener.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function NotificationsPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{
    show?: string;
    account?: string;
    type?: string;
  }>();
  const filter = parseNotificationsFilter(params.show);
  const type = parseNotificationType(params.type);
  const { notificationsService, orgsService, prsService, usersService } =
    useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const { openPullRequest, openReviewChanges, startReviewAndOpen } =
    usePullRequestOpener(me.data);

  const orgs = useResource(
    orgsService.queries.queryMyOrgs,
    { subscribe: true },
    [],
  );

  // the filter is a login, the query needs an id: an unknown login is dropped,
  // as is any when the accounts cannot be read, so the list is still shown.
  const accounts =
    me.fetched && orgs.fetched ? buildPrAccounts(me.data, orgs.data) : [];
  const selectedAccount = accounts.find(
    ({ login }) => login === params.account,
  );
  const accountId = selectedAccount?.id;
  const pending =
    params.account !== undefined && (me.initialLoading || orgs.initialLoading);

  const queryParams: QueryMyNotificationsParams = { filter, accountId, type };
  const listScope = `notifications of ${JSON.stringify(queryParams)}`;
  const notifications = useNotificationsWithDoneActions(
    useResource(
      notificationsService.queries.queryMyNotifications,
      { params: queryParams, subscribe: true, skip: pending },
      [filter, accountId, type, pending],
    ),
    filter,
    listScope,
  );
  const { dialog, openDialog } = useRowDialog(useRecordDoneAction(listScope));

  return (
    <>
      <NotificationsScreen
        notifications={notifications}
        pending={pending}
        filter={filter}
        accounts={accounts}
        selectedAccountLogin={selectedAccount?.login}
        type={type}
        onFilterChange={(next) => {
          router.setParams({ show: next === "all" ? "all" : undefined });
        }}
        onSelectAccountLogin={(account) => {
          router.setParams({ account });
        }}
        onTypeChange={(next) => {
          router.setParams({ type: next });
        }}
        onOpen={openPullRequest}
        onStartReview={(notification, prId) =>
          startReviewAndOpen(notification, () =>
            prsService.operations.startReview({ prId }),
          )
        }
        onReviewChanges={openReviewChanges}
        onDecline={(notification, prId) => {
          const { orgLogin, repoName, number, title } = notification;
          openDialog(
            "decline",
            { _id: prId, orgLogin, repoName, number, title, headSha: null },
            () => {
              openPullRequest(notification);
            },
          );
        }}
      />
      {dialog}
    </>
  );
}
