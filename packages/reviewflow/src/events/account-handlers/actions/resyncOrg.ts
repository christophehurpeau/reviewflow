import type { MongoStores } from "@reviewflow/core";
import { checkSyncRepositoryFile } from "../../../account-options/checkSyncRepositoryFile.ts";
import { getExistingAccountContext } from "../../../context/accountContext.ts";
import { lockAccount } from "../../../context/accountLock.ts";
import { syncAccountLogin } from "../../../context/syncAccountLogin.ts";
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
 * webhooks. A change of the options file missed meanwhile records a divergence.
 */
export const resyncOrg = async (
  mongoStores: MongoStores,
  octokit: InstallationOctokit,
  installationId: number,
  org: { id: number; login: string },
): Promise<void> => {
  const accountInfo = { type: "Organization" as const, ...org };
  await lockAccount(org.id, async () => {
    await syncAccountLogin(mongoStores, accountInfo);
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

    const accountContext = await getExistingAccountContext(accountInfo);
    await accountContext?.updateGithubTeamMembers();
    await accountContext?.slack.pruneRemovedMembers();
  });

  await checkSyncRepositoryFile({ mongoStores, octokit, accountId: org.id });
};
