import { parseNotificationsFilter } from "@reviewflow/modules";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { openPullRequest } from "#/openPullRequest.ts";
import { NotificationsScreen } from "#/sections/notifications/NotificationsScreen.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function NotificationsPage(): ReactNode {
  const router = useRouter();
  const params = useLocalSearchParams<{ show?: string }>();
  const filter = parseNotificationsFilter(params.show);
  const { notificationsService, prsService } = useReviewflowServices();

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
      onOpen={({ url }) => {
        openPullRequest(url);
      }}
      onStartReview={async ({ url }, prId) => {
        // before awaiting: the browser only opens a tab during the press
        openPullRequest(url);
        await prsService.operations.startReview({ prId });
      }}
    />
  );
}
