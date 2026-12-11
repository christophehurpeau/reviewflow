import type { MergeBy, UserSummary } from "@reviewflow/modules";
import {
  ActionButton,
  ConfirmationMessage,
  ExternalLinkButton,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { MergeBySection } from "#/components/merge-by-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonBlock } from "#/components/skeleton.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { reviewflowName } from "#/reviewflowName.ts";

const userInstallUrl = `https://github.com/settings/apps/${reviewflowName}/installations/new`;

interface InstallationStatusProps {
  installed: boolean;
  onForceSync: () => Promise<void>;
}

function InstallationStatus({
  installed,
  onForceSync,
}: InstallationStatusProps): ReactNode {
  if (installed) {
    return (
      <View className="gap-m">
        <ConfirmationMessage>
          {`${reviewflowName} is installed for this user.`}
        </ConfirmationMessage>
        <View className="flex-row">
          <ActionButton
            expectedDurationMs={10_000}
            text="Force sync"
            errorToMessage={errorToMessage}
            onPress={onForceSync}
          />
        </View>
      </View>
    );
  }

  return (
    <View className="gap-m">
      <WarningMessage>
        {`${reviewflowName} is not installed for this user.`}
      </WarningMessage>
      <View className="flex-row">
        <ExternalLinkButton
          href={userInstallUrl}
          text="Open github configuration"
        />
      </View>
    </View>
  );
}

interface UserScreenProps {
  me: ResourceResult<UserSummary | undefined, Record<string, never>>;
  onForceSync: () => Promise<void>;
  onSetMergeBy: (mergeBy: MergeBy | null) => Promise<void>;
}

export function UserScreen({
  me,
  onForceSync,
  onSetMergeBy,
}: UserScreenProps): ReactNode {
  return (
    <Screen title="">
      <ResourceView resource={me} loading={<SkeletonBlock />}>
        {(user) => (
          <View className="gap-l">
            <InstallationStatus
              installed={user?.installed ?? false}
              onForceSync={onForceSync}
            />
            {user ? (
              <MergeBySection
                title="Merges"
                intro="Who merges a pull request when you ask for it to be merged automatically, in every organization where you have not chosen otherwise in its settings."
                audience="me"
                notChosen={{
                  label: "Not chosen",
                  description: `Each organization's default applies, set by its owners. Without one, ${reviewflowName} merges for you.`,
                }}
                mergeBy={user.mergeBy}
                onSetMergeBy={onSetMergeBy}
              />
            ) : null}
          </View>
        )}
      </ResourceView>
    </Screen>
  );
}
