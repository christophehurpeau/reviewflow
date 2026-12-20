import { useLocalSearchParams, useRouter } from "expo-router";
import type { ReactNode } from "react";
import { useCallback } from "react";
import { useResource } from "react-liwi";
import { RepositoryScreen } from "#/sections/repositories/RepositoryScreen.tsx";
import { useOrg } from "#/services/OrgProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function RepositoryPage(): ReactNode {
  const { repo } = useLocalSearchParams<{ repo: string }>();
  const router = useRouter();
  const org = useOrg();
  const { repositoriesService } = useReviewflowServices();

  const repository = useResource(
    repositoriesService.queries.queryRepository,
    { params: { accountId: org._id, name: repo }, subscribe: true },
    [org._id, repo],
  );

  // stable: the labels are read again whenever it changes
  const loadLabels = useCallback(
    (repositoryId: number) =>
      repositoriesService.operations.getRepositoryLabels({
        accountId: org._id,
        repositoryId,
      }),
    [repositoriesService, org._id],
  );

  return (
    <RepositoryScreen
      repositoryName={repo}
      repository={repository}
      loadLabels={loadLabels}
      onBack={() => {
        router.navigate(`/org/${org.login}/repositories`);
      }}
      onSync={(repositoryId) =>
        repositoriesService.operations.syncRepository({
          accountId: org._id,
          repositoryId,
        })
      }
    />
  );
}
