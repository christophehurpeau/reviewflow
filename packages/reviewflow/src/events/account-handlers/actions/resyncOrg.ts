import type { MongoStores } from "@reviewflow/core";
import { getExistingAccountContext } from "../../../context/accountContext.ts";
import type { OctokitPaginate, OctokitRestCompat } from "../../../octokit";
import { syncOrg } from "./syncOrg.ts";
import { syncTeamsAndTeamMembers } from "./syncTeams.ts";

interface InstallationOctokit {
  rest: OctokitRestCompat;
  paginate: OctokitPaginate;
}

/**
 * Members, teams and the account context cached here, all at once: the teams
 * cached per account context are otherwise refreshed only by the membership
 * webhooks.
 */
export const resyncOrg = async (
  mongoStores: MongoStores,
  octokit: InstallationOctokit,
  installationId: number,
  org: { id: number; login: string },
): Promise<void> => {
  await syncOrg(
    mongoStores,
    octokit.rest,
    octokit.paginate,
    installationId,
    org,
  );
  await syncTeamsAndTeamMembers(
    mongoStores,
    octokit.rest,
    octokit.paginate,
    org,
  );

  const accountContext = await getExistingAccountContext({
    type: "Organization",
    ...org,
  });
  await accountContext?.updateGithubTeamMembers();
  await accountContext?.slack.pruneRemovedMembers();
};
