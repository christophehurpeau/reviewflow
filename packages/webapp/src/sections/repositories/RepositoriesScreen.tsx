import type {
  QueryAccountRepositoriesParams,
  RepositorySummary,
} from "@reviewflow/modules";
import type { HeldEntry } from "alouette";
import {
  HeldListItem,
  InfoMessage,
  ListHoldScope,
  PressableListItem,
  Text,
  View,
  useHeldList,
} from "alouette";
import type { ReactNode } from "react";
import type { ResourceResult } from "react-liwi";
import { ListSection } from "#/components/list-section.tsx";
import { ResourceView } from "#/components/resource-view.tsx";
import { Screen } from "#/components/screen.tsx";

interface RepositoryListProps {
  entries: readonly HeldEntry<RepositorySummary>[];
  onSelectRepository: (repository: RepositorySummary) => void;
}

function RepositoryList({
  entries,
  onSelectRepository,
}: RepositoryListProps): ReactNode {
  return (
    <View className="gap-xs">
      {entries.map((entry) => (
        <HeldListItem key={entry.key} entry={entry}>
          <PressableListItem
            onPress={() => {
              onSelectRepository(entry.item);
            }}
          >
            <Text className="font-body-bold">
              {`${entry.item.emoji ? `${entry.item.emoji} ` : ""}${entry.item.name}`}
            </Text>
          </PressableListItem>
        </HeldListItem>
      ))}
    </View>
  );
}

const activePlacement = "active";
const archivedPlacement = "archived";

interface RepositoryListsProps {
  repositories: RepositorySummary[];
  onSelectRepository: (repository: RepositorySummary) => void;
}

/** Both lists held as one: archiving a repository moves its row from one to the other. */
function RepositoryLists({
  repositories,
  onSelectRepository,
}: RepositoryListsProps): ReactNode {
  const entries = useHeldList({
    items: repositories,
    keyOf: (repository) => String(repository._id),
    placementOf: (repository) =>
      repository.archived ? archivedPlacement : activePlacement,
  });
  const archivedEntries = entries.filter(
    (entry) => entry.placement === archivedPlacement,
  );

  return (
    <View className="gap-l">
      <RepositoryList
        entries={entries.filter((entry) => entry.placement === activePlacement)}
        onSelectRepository={onSelectRepository}
      />
      {archivedEntries.length > 0 && (
        <ListSection title="Archived">
          <RepositoryList
            entries={archivedEntries}
            onSelectRepository={onSelectRepository}
          />
        </ListSection>
      )}
    </View>
  );
}

interface RepositoriesScreenProps {
  repositories: ResourceResult<
    RepositorySummary[],
    QueryAccountRepositoriesParams
  >;
  onSelectRepository: (repository: RepositorySummary) => void;
}

export function RepositoriesScreen({
  repositories,
  onSelectRepository,
}: RepositoriesScreenProps): ReactNode {
  return (
    <Screen title="Repositories">
      <ResourceView resource={repositories}>
        {(repositoryList) => {
          if (repositoryList.length === 0) {
            return (
              <InfoMessage>
                No repository seen yet. A repository shows up once reviewflow
                has handled an event for it.
              </InfoMessage>
            );
          }

          return (
            <ListHoldScope>
              <RepositoryLists
                repositories={repositoryList}
                onSelectRepository={onSelectRepository}
              />
            </ListHoldScope>
          );
        }}
      </ResourceView>
    </Screen>
  );
}
