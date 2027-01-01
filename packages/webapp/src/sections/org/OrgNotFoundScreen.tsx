import { Button, ExternalLinkButton, View, WarningMessage } from "alouette";
import type { ReactNode } from "react";
import { Screen } from "#/components/screen.tsx";
import { installUrl } from "#/githubInstallation.ts";
import { reviewflowName } from "#/reviewflowName.ts";

interface OrgNotFoundScreenProps {
  orgLogin: string;
  onBack: () => void;
}

export function OrgNotFoundScreen({
  orgLogin,
  onBack,
}: OrgNotFoundScreenProps): ReactNode {
  return (
    <Screen title={orgLogin}>
      <View className="gap-m">
        <WarningMessage>
          {`You have no access to ${orgLogin}, or reviewflow is not installed on it.`}
        </WarningMessage>
        <View className="flex-row flex-wrap gap-sm">
          <ExternalLinkButton
            href={installUrl}
            text={`Install ${reviewflowName}`}
          />
          <Button
            accent="neutral"
            variant="soft"
            text="Back to settings"
            onPress={onBack}
          />
        </View>
      </View>
    </Screen>
  );
}
