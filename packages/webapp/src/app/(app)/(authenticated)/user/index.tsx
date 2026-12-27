import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { UserConfigurationScreen } from "#/sections/user/UserConfigurationScreen.tsx";
import { useAuthenticatedUser } from "#/services/AuthenticatedUserProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function UserConfigurationPage(): ReactNode {
  const user = useAuthenticatedUser();
  const { usersService, accountOptionsService, repositoriesService } =
    useReviewflowServices();
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);
  const accountOptions = useResource(
    accountOptionsService.queries.queryAccountOptions,
    { params: { accountId: user.id }, subscribe: true },
    [user.id],
  );
  const publicHolidaysCountries = useResource(
    accountOptionsService.queries.queryPublicHolidaysCountries,
    {},
    [],
  );
  const repositories = useResource(
    repositoriesService.queries.queryAccountRepositories,
    { params: { accountId: user.id }, subscribe: true },
    [user.id],
  );

  return (
    <UserConfigurationScreen
      me={me}
      accountOptions={{
        options: accountOptions,
        repositories,
        publicHolidaysCountries,
        onSaveOptions: (options, basedOn) =>
          accountOptionsService.operations.setAccountOptions({
            accountId: user.id,
            options,
            basedOn,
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
    />
  );
}
