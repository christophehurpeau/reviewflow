import type { MergeBy, UserSummary } from "@reviewflow/modules";
import { View } from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { MergeBySection } from "#/components/merge-by-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonBlock } from "#/components/skeleton.tsx";
import { reviewflowName } from "#/reviewflowName.ts";

interface PreferencesScreenProps {
  me: ResourceResult<UserSummary | undefined, Record<string, never>>;
  onBack: () => void;
  onSetMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

/** what the viewer chooses for themselves in every account, unless an org's preferences say otherwise */
export function PreferencesScreen({
  me,
  onBack,
  onSetMergeBy,
}: PreferencesScreenProps): ReactNode {
  return (
    <Screen title="Preferences" backLabel="Back to settings" onBack={onBack}>
      <ResourceView resource={me} loading={<SkeletonBlock />}>
        {(user) =>
          user ? (
            <View className="lg:max-w-[720px]">
              <MergeBySection
                title="Merges"
                intro="Who merges a pull request when you ask for it to be merged automatically, in every organization where your preferences for that organization choose nothing."
                audience="me"
                notChosen={{
                  label: "Not chosen",
                  description: `Each organization's default applies, set by its owners. Without one, ${reviewflowName} merges for you.`,
                }}
                mergeBy={user.mergeBy}
                onSetMergeBy={onSetMergeBy}
              />
            </View>
          ) : null
        }
      </ResourceView>
    </Screen>
  );
}
