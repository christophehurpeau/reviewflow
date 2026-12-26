import type { NotificationSummary } from "@reviewflow/modules";
import {
  formatNotificationDoneReason,
  formatNotificationText,
} from "@reviewflow/modules";
import { Badge, Icon, Text, View } from "alouette";
import { CheckCircleRegularIcon } from "alouette-icons/phosphor-icons/CheckCircle";
import { EyeRegularIcon } from "alouette-icons/phosphor-icons/Eye";
import type { ReactNode } from "react";

interface NotificationRowProps {
  notification: NotificationSummary;
}

export function NotificationRow({
  notification,
}: NotificationRowProps): ReactNode {
  const { orgLogin, repoName, number, title, status, doneReason } =
    notification;
  const isDone = status === "done";

  return (
    <View className="flex-1 flex-row items-start gap-sm">
      <Icon
        icon={isDone ? <CheckCircleRegularIcon /> : <EyeRegularIcon />}
        size={20}
        className={isDone ? "text-muted" : "text-accent"}
      />
      <View className="min-w-0 flex-1 gap-xxs">
        <Text className="font-mono text-xs text-muted">
          {`${orgLogin}/${repoName}#${number}`}
        </Text>
        <Text className={isDone ? "text-muted" : "font-body-bold"}>
          {title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text className="text-muted text-sm">
            {formatNotificationText(notification)}
          </Text>
          {isDone && doneReason ? (
            <Badge size="sm">{formatNotificationDoneReason(doneReason)}</Badge>
          ) : null}
        </View>
      </View>
    </View>
  );
}
