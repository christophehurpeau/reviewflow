import type { ReactNode } from "react";
import { useResource } from "react-liwi";
import { OrgPreferencesScreen } from "#/sections/org/OrgPreferencesScreen.tsx";
import { useOrg } from "#/services/OrgProvider.tsx";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";

export default function OrgPreferencesPage(): ReactNode {
  const org = useOrg();
  const { orgsService, usersService } = useReviewflowServices();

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
  const me = useResource(usersService.queries.queryMe, { subscribe: true }, []);

  return (
    <OrgPreferencesScreen
      orgLogin={org.login}
      settings={settings}
      dmSettings={dmSettings}
      mergeByPolicy={mergeByPolicy}
      me={me}
      onSetMyMergeBy={(mergeBy) =>
        orgsService.operations.setMyOrgMergeBy({ orgId: org._id, mergeBy })
      }
    />
  );
}
