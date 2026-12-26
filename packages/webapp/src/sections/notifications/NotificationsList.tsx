import type { NotificationSummary } from "@reviewflow/modules";
import { formatDay } from "@reviewflow/modules";
import {
  HeldListItem,
  PressableListItem,
  Text,
  View,
  useHeldList,
} from "alouette";
import type { HeldEntry } from "alouette";
import type { ReactNode } from "react";
import { StartReviewButton } from "#/components/start-review-button.tsx";
import { NotificationRow } from "./NotificationRow.tsx";

const keyOfNotification = ({ _id }: NotificationSummary): string => _id;

const dayOfNotification = ({ notifiedAt }: NotificationSummary): string =>
  formatDay(notifiedAt);

interface NotificationsListProps {
  notifications: readonly NotificationSummary[];
  emptyState: ReactNode;
  onOpen: (notification: NotificationSummary) => void;
  /** must reject on failure: the row's button renders the message itself */
  onStartReview: (
    notification: NotificationSummary,
    prId: string,
  ) => Promise<void>;
}

/** Holds only inside a `ListHoldScope`. */
export function NotificationsList({
  notifications,
  emptyState,
  onOpen,
  onStartReview,
}: NotificationsListProps): ReactNode {
  const entries = useHeldList({
    items: notifications,
    keyOf: keyOfNotification,
    placementOf: dayOfNotification,
  });

  if (entries.length === 0) return emptyState;

  const renderStartReview = (notification: NotificationSummary): ReactNode => {
    const { prId, status } = notification;
    if (prId === null || status === "done") return null;
    return (
      <StartReviewButton
        onStartReview={() => onStartReview(notification, prId)}
      />
    );
  };

  const renderEntry = (entry: HeldEntry<NotificationSummary>): ReactNode => {
    const notification = entry.item;
    const { orgLogin, repoName, number, title } = notification;
    return (
      <HeldListItem key={entry.key} entry={entry}>
        <PressableListItem
          // a button row would nest the action's button inside it
          role="listitem"
          aria-label={`Open ${orgLogin}/${repoName}#${number} ${title}`}
          actions={renderStartReview(notification)}
          onPress={() => {
            onOpen(notification);
          }}
        >
          <NotificationRow notification={notification} />
        </PressableListItem>
      </HeldListItem>
    );
  };

  const entriesByDay = Map.groupBy(entries, ({ placement }) => placement);

  return (
    <View className="gap-m">
      {[...entriesByDay].map(([day, ofDay]) => (
        <View key={day} className="gap-xs">
          <Text className="text-xs font-body-bold text-muted">{day}</Text>
          <View role="list" className="gap-xs">
            {ofDay.map(renderEntry)}
          </View>
        </View>
      ))}
    </View>
  );
}
