import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { OrgSettingsScreen } from "#/sections/org/OrgSettingsScreen.tsx";
import { useOrg } from "#/services/OrgProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function OrgSettingsPage(): ReactNode {
  const org = useOrg();
  const { orgsService, accountOptionsService, repositoriesService } =
    useReviewflowServices();

  const settings = useResource(
    orgsService.queries.queryOrgSettings,
    { params: { orgLogin: org.login }, subscribe: true },
    [org.login],
  );
  const dmSettings = useResource(
    orgsService.queries.queryMyDmSettings,
    { params: { orgId: org._id }, subscribe: true },
    [org._id],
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
    <OrgSettingsScreen
      orgLogin={org.login}
      settings={settings}
      dmSettings={dmSettings}
      personalTokensPolicy={personalTokensPolicy}
      mergeByPolicy={mergeByPolicy}
      accountOptions={{
        options: accountOptions,
        repositories,
        teams,
        onSaveOptions: (options) =>
          accountOptionsService.operations.setAccountOptions({
            accountId: org._id,
            options,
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
      onSetMyMergeBy={(mergeBy) =>
        orgsService.operations.setMyOrgMergeBy({ orgId: org._id, mergeBy })
      }
      onSetOrgMergeBy={(mergeBy) =>
        orgsService.operations.setOrgMergeBy({ orgId: org._id, mergeBy })
      }
    />
  );
}
