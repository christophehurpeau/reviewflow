import type {
  NotificationSummary,
  NotificationType,
  NotificationsFilter,
  QueryMyNotificationsParams,
} from "@reviewflow/modules";
import { parseNotificationsFilter } from "@reviewflow/modules";
import { EmptyState, ListHoldScope, Tab, Tabs, Text, View } from "alouette";
import { BellRegularIcon } from "alouette-icons/phosphor-icons/Bell";
import { ConfettiRegularIcon } from "alouette-icons/phosphor-icons/Confetti";
import { FunnelRegularIcon } from "alouette-icons/phosphor-icons/Funnel";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { PrsAccountFilter } from "#/sections/prs/PrsAccountFilter.tsx";
import type { PrAccount } from "#/sections/prs/prAccounts.ts";
import { getScreenLiveUpdatesPausedBy } from "#/services/getScreenLiveUpdatesPausedBy.ts";
import { NotificationTypeFilter } from "./NotificationTypeFilter.tsx";
import { NotificationsList } from "./NotificationsList.tsx";

export type NotificationsResource = ResourceResult<
  NotificationSummary[],
  QueryMyNotificationsParams
>;

interface NotificationsScreenProps {
  notifications: NotificationsResource;
  /** the account filter is still unresolved, so nothing has been queried yet */
  pending: boolean;
  filter: NotificationsFilter;
  /** none while not read */
  accounts: PrAccount[];
  selectedAccountLogin: string | undefined;
  type: NotificationType | undefined;
  onFilterChange: (filter: NotificationsFilter) => void;
  onSelectAccountLogin: (accountLogin: string | undefined) => void;
  onTypeChange: (type: NotificationType | undefined) => void;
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

const emptyStates: Record<NotificationsFilter, ReactNode> = {
  todo: (
    <EmptyState icon={<ConfettiRegularIcon />} title="Nothing left to do" />
  ),
  all: <EmptyState icon={<BellRegularIcon />} title="No notifications" />,
};

const noMatch = (
  <EmptyState icon={<FunnelRegularIcon />} title="No match">
    No notification matches these filters.
  </EmptyState>
);

export function NotificationsScreen({
  notifications,
  pending,
  filter,
  accounts,
  selectedAccountLogin,
  type,
  onFilterChange,
  onSelectAccountLogin,
  onTypeChange,
  onOpen,
  onStartReview,
  onReviewChanges,
  onDecline,
}: NotificationsScreenProps): ReactNode {
  const total = notifications.fetched ? notifications.meta.total : 0;
  const isNarrowed = selectedAccountLogin !== undefined || type !== undefined;

  return (
    <Screen
      title="Notifications"
      liveUpdatesPausedBy={getScreenLiveUpdatesPausedBy([notifications])}
    >
      <View className="flex-row flex-wrap items-center gap-sm">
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
        <PrsAccountFilter
          accounts={accounts}
          selectedAccountLogin={selectedAccountLogin}
          onSelectAccountLogin={onSelectAccountLogin}
        />
        <NotificationTypeFilter type={type} onTypeChange={onTypeChange} />
      </View>
      <ResourceView resource={notifications} pending={pending}>
        {(list) => (
          <ListHoldScope className="gap-m">
            <NotificationsList
              // another filter is another list, not the same one changing
              key={[filter, selectedAccountLogin, type].join(" ")}
              notifications={list}
              emptyState={isNarrowed ? noMatch : emptyStates[filter]}
              onOpen={onOpen}
              onStartReview={onStartReview}
              onReviewChanges={onReviewChanges}
              onDecline={onDecline}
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
