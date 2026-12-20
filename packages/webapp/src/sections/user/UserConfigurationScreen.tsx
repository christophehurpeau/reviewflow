import type { UserSummary } from "@reviewflow/modules";
import {
  ActionButton,
  ConfirmationMessage,
  ExternalLinkButton,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { Columns } from "#/components/columns.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonBlock } from "#/components/skeleton.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { reviewflowName } from "#/reviewflowName.ts";
import type { AccountOptionsSectionsProps } from "#/sections/account-options/AccountOptionsSections.tsx";
import {
  LoadedAccountOptionsSection,
  LoadedRepositorySyncSection,
} from "#/sections/account-options/AccountOptionsSections.tsx";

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

/** a personal account has no teams, and the screen has the login */
export type UserAccountOptionsProps = Omit<
  AccountOptionsSectionsProps,
  "accountLogin" | "teams"
>;

interface UserConfigurationScreenProps {
  me: ResourceResult<UserSummary | undefined, Record<string, never>>;
  accountOptions: UserAccountOptionsProps;
  onForceSync: () => Promise<void>;
}

/** how reviewflow behaves on the repositories of the viewer's own account */
export function UserConfigurationScreen({
  me,
  accountOptions,
  onForceSync,
}: UserConfigurationScreenProps): ReactNode {
  return (
    <Screen title="">
      <ResourceView resource={me} loading={<SkeletonBlock />}>
        {(user) => (
          <View className="gap-l">
            <InstallationStatus
              installed={user?.installed ?? false}
              onForceSync={onForceSync}
            />
            {user?.installed ? (
              <Columns>
                <LoadedAccountOptionsSection
                  accountLogin={user.login}
                  {...accountOptions}
                />
                <LoadedRepositorySyncSection
                  accountLogin={user.login}
                  {...accountOptions}
                />
              </Columns>
            ) : null}
          </View>
        )}
      </ResourceView>
    </Screen>
  );
}
