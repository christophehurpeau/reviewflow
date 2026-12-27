import type { AccountInfo } from "@reviewflow/core";
import type { OctokitRestCompat } from "../octokit";

/**
 * The account of an installation as GitHub has it now. Nothing of an account
 * may be synced with the installation of another one: GitHub would answer it
 * with what is public only. Read with the app's own token, which octokit uses
 * for this route.
 */
export const readInstallationAccount = async (
  octokit: { rest: Pick<OctokitRestCompat, "apps"> },
  installationId: number,
  accountId: number,
): Promise<Pick<AccountInfo, "id" | "login">> => {
  const {
    data: { account },
  } = await octokit.rest.apps.getInstallation({
    installation_id: installationId,
  });
  if (!account || !("login" in account) || Number(account.id) !== accountId) {
    throw new Error(
      `installation ${installationId} does not belong to account ${accountId}`,
    );
  }
  return { id: accountId, login: account.login };
};
