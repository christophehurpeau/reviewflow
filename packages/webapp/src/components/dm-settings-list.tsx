import type {
  MessageCategory,
  NotificationTarget,
  OrgSettings,
} from "@reviewflow/modules";
import { messageCategories } from "@reviewflow/modules";
import { ErrorMessage, Switch, Text, View } from "alouette";
import type { ReactNode } from "react";
import { useOperation } from "react-liwi";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

interface DmSettingsListProps {
  orgId: number;
  target: NotificationTarget;
  /** only the categories it names are listed */
  messageLabels: Partial<Record<MessageCategory, string>>;
  defaultDmSettings: OrgSettings["defaultDmSettings"];
  settings: Partial<Record<MessageCategory, boolean>>;
}

export function DmSettingsList({
  orgId,
  target,
  messageLabels,
  defaultDmSettings,
  settings,
}: DmSettingsListProps): ReactNode {
  const { orgsService } = useReviewflowServices();
  const [setDmSetting, { error }] = useOperation(
    orgsService.operations.setDmSetting,
  );

  return (
    <View className="gap-xs">
      {error ? <ErrorMessage>{error.message}</ErrorMessage> : null}
      {messageCategories.map((category) => {
        const label = messageLabels[category];
        if (label === undefined) return null;
        const labelId = `${target}-setting-${category}`;
        return (
          <View key={category} className="flex-row items-center gap-m">
            <Switch
              checked={settings[category] ?? defaultDmSettings[category]}
              aria-labelledby={labelId}
              onValueChange={(value) => {
                setDmSetting({ orgId, target, key: category, value }).catch(
                  console.error,
                );
              }}
            />
            <Text nativeID={labelId} className="flex-1 font-body">
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
