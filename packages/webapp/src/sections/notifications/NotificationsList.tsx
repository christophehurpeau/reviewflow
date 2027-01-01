import type { NotificationSummary } from "@reviewflow/modules";
import { formatDay, selectReviewRequestAction } from "@reviewflow/modules";
import { ReviewRequestActions } from "@reviewflow/ui";
import {
  HeldListItem,
  PressableListItem,
  Text,
  View,
  useHeldList,
} from "alouette";
import type { HeldEntry } from "alouette";
import type { ReactNode } from "react";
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
  onReviewChanges: (notification: NotificationSummary) => void;
  /** asks to confirm it, in a dialog that outlives the row */
  onDecline: (notification: NotificationSummary, prId: string) => void;
}

/** Holds only inside a `ListHoldScope`. */
export function NotificationsList({
  notifications,
  emptyState,
  onOpen,
  onStartReview,
  onReviewChanges,
  onDecline,
}: NotificationsListProps): ReactNode {
  const entries = useHeldList({
    items: notifications,
    keyOf: keyOfNotification,
    placementOf: dayOfNotification,
  });

  if (entries.length === 0) return emptyState;

  const renderActions = (notification: NotificationSummary): ReactNode => {
    const { orgLogin, repoName, number, prId, status } = notification;
    if (prId === null || status === "done") return null;
    const action = selectReviewRequestAction(notification);
    const canDecline = notification.viewerCanDecline === true;
    if (action === null && !canDecline) return null;
    return (
      <ReviewRequestActions
        pullRequest={`${orgLogin}/${repoName}#${number}`}
        action={action}
        decline={
          canDecline
            ? {
                onPress: () => {
                  onDecline(notification, prId);
                },
              }
            : null
        }
        onStartReview={() => onStartReview(notification, prId)}
        onReviewChanges={() => {
          onReviewChanges(notification);
        }}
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
          actions={renderActions(notification)}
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
