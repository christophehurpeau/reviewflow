import type {
  NotificationSummary,
  NotificationsFilter,
  QueryMyNotificationsParams,
} from "@reviewflow/modules";
import { parseNotificationsFilter } from "@reviewflow/modules";
import { EmptyState, ListHoldScope, Tab, Tabs, Text, View } from "alouette";
import { BellRegularIcon } from "alouette-icons/phosphor-icons/Bell";
import { ConfettiRegularIcon } from "alouette-icons/phosphor-icons/Confetti";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { getScreenLiveUpdatesPausedBy } from "#/services/getScreenLiveUpdatesPausedBy.ts";
import { NotificationsList } from "./NotificationsList.tsx";

export type NotificationsResource = ResourceResult<
  NotificationSummary[],
  QueryMyNotificationsParams
>;

interface NotificationsScreenProps {
  notifications: NotificationsResource;
  filter: NotificationsFilter;
  onFilterChange: (filter: NotificationsFilter) => void;
  onOpen: (notification: NotificationSummary) => void;
  /** must reject on failure: the row's button renders the message itself */
  onStartReview: (
    notification: NotificationSummary,
    prId: string,
  ) => Promise<void>;
}

const emptyStates: Record<NotificationsFilter, ReactNode> = {
  todo: (
    <EmptyState icon={<ConfettiRegularIcon />} title="Nothing left to do" />
  ),
  all: <EmptyState icon={<BellRegularIcon />} title="No notifications" />,
};

export function NotificationsScreen({
  notifications,
  filter,
  onFilterChange,
  onOpen,
  onStartReview,
}: NotificationsScreenProps): ReactNode {
  const total = notifications.fetched ? notifications.meta.total : 0;

  return (
    <Screen
      title="Notifications"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([notifications])}
    >
      <View className="flex-row">
        <Tabs
          aria-label="Notifications shown"
          value={filter}
          onValueChange={(next) => {
            onFilterChange(parseNotificationsFilter(next));
          }}
        >
          <Tab value="todo" label="To do" />
          <Tab value="all" label="All" />
        </Tabs>
      </View>
      <ResourceView resource={notifications}>
        {(list) => (
          <ListHoldScope className="gap-m">
            <NotificationsList
              // another filter is another list, not the same one changing
              key={filter}
              notifications={list}
              emptyState={emptyStates[filter]}
              onOpen={onOpen}
              onStartReview={onStartReview}
            />
            {total > list.length ? (
              <Text className="text-sm text-muted">
                {`Showing ${list.length} of ${total}`}
              </Text>
            ) : null}
          </ListHoldScope>
        )}
      </ResourceView>
    </Screen>
  );
}
