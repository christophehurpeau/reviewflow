import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { UserScreen } from "#/sections/user/UserScreen.tsx";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function UserPage(): ReactNode {
  const user = useAuthenticatedUser();
  const { usersService, accountOptionsService, repositoriesService } =
    useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const accountOptions = useResource(
    accountOptionsService.queries.queryAccountOptions,
    { params: { accountId: user.id }, subscribe: true },
    [user.id],
  );
  const repositories = useResource(
    repositoriesService.queries.queryAccountRepositories,
    { params: { accountId: user.id }, subscribe: true },
    [user.id],
  );

  return (
    <UserScreen
      me={me}
      accountOptions={{
        options: accountOptions,
        repositories,
        onSaveOptions: (options) =>
          accountOptionsService.operations.setAccountOptions({
            accountId: user.id,
            options,
          }),
        onSetRepositorySync: (repositoryId) =>
          accountOptionsService.operations.setAccountOptionsRepositorySync({
            accountId: user.id,
            repositoryId,
          }),
        onOverwriteRepository: () =>
          accountOptionsService.operations.overwriteAccountOptionsRepository({
            accountId: user.id,
          }),
      }}
      onForceSync={() => usersService.operations.forceSync()}
      onSetMergeBy={(mergeBy) =>
        usersService.operations.setMergeBy({ mergeBy })
      }
    />
  );
}
