import type { OpenPullRequestsIn } from "@reviewflow/modules";
import {
  defaultOpenPullRequestsIn,
  isOpenPullRequestsIn,
  localAppUrl,
} from "@reviewflow/modules";
import { ErrorMessage, RadioCard, RadioCardGroup, Text } from "alouette";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { DesktopAppLink } from "#/components/desktop-app-link.tsx";
import { SettingsSection } from "#/components/settings-section.tsx";
import { errorToMessage } from "#/errorToMessage.ts";

interface OpenPullRequestsInSectionProps {
  /** absent = not chosen */
  openPullRequestsIn: OpenPullRequestsIn | undefined;
  onSetOpenPullRequestsIn: (
    openPullRequestsIn: OpenPullRequestsIn,
  ) => Promise<void>;
}

export function OpenPullRequestsInSection({
  openPullRequestsIn = defaultOpenPullRequestsIn,
  onSetOpenPullRequestsIn,
}: OpenPullRequestsInSectionProps): ReactNode {
  const labelId = useId();
  const [error, setError] = useState<unknown>();

  return (
    <SettingsSection title="Pull requests">
      <Text nativeID={labelId} className="text-sm text-muted">
        Where a pull request opens when you select it or start its review.
      </Text>
      {error ? (
        <ErrorMessage variant="flat">{errorToMessage(error)}</ErrorMessage>
      ) : null}
      <RadioCardGroup
        variant="outlined"
        aria-labelledby={labelId}
        value={openPullRequestsIn}
        onValueChange={(value) => {
          if (!isOpenPullRequestsIn(value)) return;
          setError(undefined);
          onSetOpenPullRequestsIn(value).catch(setError);
        }}
      >
        <RadioCard value="webapp" label="In this webapp" />
        <RadioCard value="github" label="On GitHub" />
        <RadioCard
          value="app"
          label="In the reviewflow app"
          description={`Runs on your computer, and has to be open, on its default address ${localAppUrl}.`}
        />
      </RadioCardGroup>
      <DesktopAppLink />
    </SettingsSection>
  );
}
