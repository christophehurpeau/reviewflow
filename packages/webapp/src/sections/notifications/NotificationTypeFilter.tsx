import type { NotificationType } from "@reviewflow/modules";
import { parseNotificationType } from "@reviewflow/modules";
import type { SelectOption } from "alouette";
import { FunnelRegularIcon } from "alouette-icons/phosphor-icons/Funnel";
import type { ReactNode } from "react";
import { PrFilterMenu } from "#/sections/prs/PrFilterMenu.tsx";

const typeLabels: Record<NotificationType, string> = {
  review: "Your review",
  "team-review": "Your team's review",
};

const typeOptions: SelectOption[] = Object.entries(typeLabels).map(
  ([value, label]) => ({ label, value }),
);

interface NotificationTypeFilterProps {
  type: NotificationType | undefined;
  onTypeChange: (type: NotificationType | undefined) => void;
}

export function NotificationTypeFilter({
  type,
  onTypeChange,
}: NotificationTypeFilterProps): ReactNode {
  return (
    <PrFilterMenu
      label="Type"
      allLabel="All types"
      icon={<FunnelRegularIcon />}
      options={typeOptions}
      value={type}
      onValueChange={(next) => {
        onTypeChange(parseNotificationType(next));
      }}
    />
  );
}
