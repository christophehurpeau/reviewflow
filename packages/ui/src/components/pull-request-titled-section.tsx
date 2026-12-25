import { Text, View } from "alouette";
import type { ReactNode } from "react";

/**
 * A sidebar section without a modal editor, titled as `FormEditableSection`
 * titles those that have one, so the two kinds read alike side by side.
 */
export function TitledSection({
  title,
  action,
  children,
}: {
  title: string;
  /** at the end of the title's row, where the others have their edit button */
  action?: ReactNode;
  children: ReactNode;
}): ReactNode {
  return (
    <View className="gap-sm">
      <View className="flex-row items-start justify-between gap-sm">
        <Text className="shrink font-heading-bold text-xl">{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}
