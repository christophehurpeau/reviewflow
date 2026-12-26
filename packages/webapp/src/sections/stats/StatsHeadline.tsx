import { Text, View } from "alouette";
import type { ReactNode } from "react";

interface StatsHeadlineProps {
  value: string;
  /** what the value is, after it */
  label: string;
}

/** What a card says first, where several cards share the screen. */
export function StatsHeadline({ value, label }: StatsHeadlineProps): ReactNode {
  return (
    <View className="flex-row flex-wrap items-baseline gap-x-xs">
      <Text className="font-heading-extrabold text-2xl">{value}</Text>
      <Text className="text-muted">{label}</Text>
    </View>
  );
}
