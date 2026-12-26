import { parseNotificationsFilter } from "@reviewflow/modules";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { NotificationsScreen } from "#/sections/notifications/NotificationsScreen.tsx";
import { usePullRequestOpener } from "#/sections/pull-request/usePullRequestOpener.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function NotificationsPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{ show?: string }>();
  const filter = parseNotificationsFilter(params.show);
  const { notificationsService, prsService, usersService } =
    useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const { openPullRequest, startReviewAndOpen } = usePullRequestOpener(me.data);

  const notifications = useResource(
    notificationsService.queries.queryMyNotifications,
    { params: { filter }, subscribe: true },
    [filter],
  );

  return (
    <NotificationsScreen
      notifications={notifications}
      filter={filter}
      onFilterChange={(next) => {
        router.setParams({ show: next === "all" ? "all" : undefined });
      }}
      onOpen={openPullRequest}
      onStartReview={(notification, prId) =>
        startReviewAndOpen(notification, () =>
          prsService.operations.startReview({ prId }),
        )
      }
    />
  );
}
