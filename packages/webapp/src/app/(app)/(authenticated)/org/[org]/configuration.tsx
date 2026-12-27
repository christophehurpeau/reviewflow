import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { OrgConfigurationScreen } from "#/sections/org/OrgConfigurationScreen.tsx";
import { useOrg } from "#/services/OrgProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function OrgConfigurationPage(): ReactNode {
  const org = useOrg();
  const { orgsService, accountOptionsService, repositoriesService } =
    useReviewflowServices();

  const settings = useResource(
    orgsService.queries.queryOrgSettings,
    { params: { orgLogin: org.login }, subscribe: true },
    [org.login],
  );
  const mergeByPolicy = useResource(
    orgsService.queries.queryOrgMergeByPolicy,
    { params: { orgId: org._id }, subscribe: true },
    [org._id],
  );
  const personalTokensPolicy = useResource(
    orgsService.queries.queryOrgPersonalTokensPolicy,
    { params: { orgId: org._id }, subscribe: true },
    [org._id],
  );

  const accountOptions = useResource(
    accountOptionsService.queries.queryAccountOptions,
    { params: { accountId: org._id }, subscribe: true },
    [org._id],
  );
  const publicHolidaysCountries = useResource(
    accountOptionsService.queries.queryPublicHolidaysCountries,
    {},
    [],
  );
  const repositories = useResource(
    repositoriesService.queries.queryAccountRepositories,
    { params: { accountId: org._id }, subscribe: true },
    [org._id],
  );
  const teams = useResource(
    orgsService.queries.queryOrgTeams,
    { params: { orgId: org._id }, subscribe: false },
    [org._id],
  );

  return (
    <OrgConfigurationScreen
      orgLogin={org.login}
      settings={settings}
      personalTokensPolicy={personalTokensPolicy}
      mergeByPolicy={mergeByPolicy}
      accountOptions={{
        options: accountOptions,
        repositories,
        teams,
        publicHolidaysCountries,
        onSaveOptions: (options, basedOn) =>
          accountOptionsService.operations.setAccountOptions({
            accountId: org._id,
            options,
            basedOn,
          }),
        onSetRepositorySync: (repositoryId) =>
          accountOptionsService.operations.setAccountOptionsRepositorySync({
            accountId: org._id,
            repositoryId,
          }),
        onOverwriteRepository: () =>
          accountOptionsService.operations.overwriteAccountOptionsRepository({
            accountId: org._id,
          }),
      }}
      onForceSync={() => orgsService.operations.forceSync({ orgId: org._id })}
      onSetAllowPersonalTokens={(allow) =>
        orgsService.operations.setAllowPersonalTokens({
          orgId: org._id,
          allow,
        })
      }
      onSetOrgMergeBy={(mergeBy) =>
        orgsService.operations.setOrgMergeBy({ orgId: org._id, mergeBy })
      }
    />
  );
}
