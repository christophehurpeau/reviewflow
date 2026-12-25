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
import { RepositoryLabelsSection } from "./RepositoryLabelsSection.tsx";
import type { LoadRepositoryLabels } from "./useRepositoryLabels.ts";
import { useRepositoryLabels } from "./useRepositoryLabels.ts";

interface RepositoryScreenProps {
  repositoryName: string;
  repository: ResourceResult<
    RepositorySummary | undefined,
    QueryRepositoryParams
  >;
  onBack: () => void;
  onSync: (repositoryId: number) => Promise<void>;
  loadLabels: LoadRepositoryLabels;
}

interface RepositoryDetailsProps {
  repository: RepositorySummary;
  onSync: (repositoryId: number) => Promise<void>;
  loadLabels: LoadRepositoryLabels;
}

function RepositoryDetails({
  repository,
  onSync,
  loadLabels,
}: RepositoryDetailsProps): ReactNode {
  const labels = useRepositoryLabels(loadLabels, repository._id);

  return (
    <View className="gap-l">
      <View className="gap-m">
        {repository.archived ? (
          <WarningMessage>
            This repository is archived on github. Its open pull requests are no
            longer available. Unarchiving it brings reviewflow back.
          </WarningMessage>
        ) : null}
        <InfoMessage>
          Per repository settings are not editable here yet.
        </InfoMessage>
        <View className="gap-xs">
          <Text className="font-body text-muted">
            Resyncing reads the repository again from github: its name, its
            settings and its labels. An archived repository is kept without its
            open pull requests. One that is deleted or no longer part of the
            installation is removed from reviewflow.
          </Text>
          <View className="flex-row gap-sm">
            <ActionButton
              expectedDurationMs={1000}
              text="Resync"
              errorToMessage={errorToMessage}
              onPress={async () => {
                await onSync(repository._id);
                await labels.reload();
              }}
            />
            <ExternalLinkButton
              href={`https://github.com/${repository.fullName}`}
              text="Open on github"
              accent="neutral"
              variant="soft"
            />
          </View>
        </View>
      </View>
      <RepositoryLabelsSection state={labels.state} />
    </View>
  );
}

export function RepositoryScreen({
  repositoryName,
  repository,
  onBack,
  onSync,
  loadLabels,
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
            <RepositoryDetails
              repository={repositoryData}
              loadLabels={loadLabels}
              onSync={onSync}
            />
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
