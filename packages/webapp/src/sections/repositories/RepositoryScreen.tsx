import type {
  QueryRepositoryParams,
  RepositorySummary,
} from "@reviewflow/modules";
import {
  ActionButton,
  ExternalLinkButton,
  InfoMessage,
  Text,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";
import { SkeletonBlock } from "#/components/skeleton.tsx";
import { errorToMessage } from "#/errorToMessage.ts";

interface RepositoryScreenProps {
  repositoryName: string;
  repository: ResourceResult<
    RepositorySummary | undefined,
    QueryRepositoryParams
  >;
  onBack: () => void;
  onSync: (repositoryId: number) => Promise<void>;
}

export function RepositoryScreen({
  repositoryName,
  repository,
  onBack,
  onSync,
}: RepositoryScreenProps): ReactNode {
  return (
    <Screen
      title={repositoryName}
      backLabel="Back to repositories"
      onBack={onBack}
    >
      <ResourceView resource={repository} loading={<SkeletonBlock />}>
        {(repositoryData) =>
          repositoryData ? (
            <View className="gap-m">
              {repositoryData.archived ? (
                <WarningMessage>
                  This repository is archived on github. Its pull requests are
                  no longer available. Unarchiving it brings reviewflow back.
                </WarningMessage>
              ) : null}
              <InfoMessage>
                Per repository settings are not editable here yet.
              </InfoMessage>
              <View className="gap-xs">
                <Text className="font-body text-muted">
                  Resyncing reads the repository again from github: its name,
                  its settings and its labels. An archived repository is kept
                  without its pull requests. One that is deleted or no longer
                  part of the installation is removed from reviewflow.
                </Text>
                <View className="flex-row gap-sm">
                  <ActionButton
                    expectedDurationMs={1000}
                    text="Resync"
                    errorToMessage={errorToMessage}
                    onPress={() => onSync(repositoryData._id)}
                  />
                  <ExternalLinkButton
                    href={`https://github.com/${repositoryData.fullName}`}
                    text="Open on github"
                    accent="neutral"
                    variant="soft"
                  />
                </View>
              </View>
            </View>
          ) : (
            <WarningMessage>
              This repository is not known to reviewflow.
            </WarningMessage>
          )
        }
      </ResourceView>
    </Screen>
  );
}
