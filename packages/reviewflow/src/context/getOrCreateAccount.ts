import type { EmitterWebhookEventName } from "@octokit/webhooks";
import { isInstallationActive } from "@reviewflow/core";
import type { AccountInfo, Org, User } from "@reviewflow/core";
import { syncOrg } from "../events/account-handlers/actions/syncOrg.ts";
import { syncTeamsAndTeamMembers } from "../events/account-handlers/actions/syncTeams.ts";
import { syncUser } from "../events/account-handlers/actions/syncUser.ts";
import type { ProbotEvent } from "../events/probot-types.ts";
import type { AppContext } from "./AppContext.ts";
import { readInstallationAccount } from "./readInstallationAccount.ts";
import { syncAccountLogin } from "./syncAccountLogin.ts";

const followRename = async <T extends Org | User>(
  mongoStores: AppContext["mongoStores"],
  account: T,
  accountInfo: AccountInfo,
): Promise<T> => {
  if (account.login === accountInfo.login) return account;
  await syncAccountLogin(mongoStores, accountInfo);
  return { ...account, login: accountInfo.login };
};

/**
 * An account reinstalled gets a new installation id, and the events missed while
 * it was uninstalled (a member removed) must be caught up: a stored id that is
 * not the event's means the account was not resynced since.
 */
const isSyncedWithInstallation = (
  account: Org | User,
  installationId: number | undefined,
): boolean =>
  !!account.installationId &&
  (installationId === undefined || account.installationId === installationId);

const requireOwnInstallation = async (
  github: ProbotEvent<EmitterWebhookEventName>["octokit"],
  installationId: number | undefined,
  accountId: number,
): Promise<void> => {
  if (installationId === undefined) return;
  await readInstallationAccount(github, installationId, accountId);
};

export const getOrCreateAccount = async <T extends EmitterWebhookEventName>(
  { mongoStores }: AppContext,
  github: ProbotEvent<T>["octokit"],
  installationId: number | undefined,
  accountInfo: AccountInfo,
): Promise<Org | User> => {
  switch (accountInfo.type!) {
    case "Organization": {
      let org = await mongoStores.orgs.findByKey(accountInfo.id);
      if (
        org &&
        isSyncedWithInstallation(org, installationId) &&
        isInstallationActive(org)
      ) {
        return followRename(mongoStores, org, accountInfo);
      }

      await requireOwnInstallation(github, installationId, accountInfo.id);
      // TODO diff org vs user...
      org = await syncOrg(
        mongoStores,
        github.rest,
        github.paginate,
        installationId,
        accountInfo,
      );
      await syncTeamsAndTeamMembers(
        mongoStores,
        github.rest,
        github.paginate,
        accountInfo,
      );
      return org;
    }

    case "User": {
      let user = await mongoStores.users.findByKey(accountInfo.id);
      if (
        user &&
        isSyncedWithInstallation(user, installationId) &&
        isInstallationActive(user)
      ) {
        return followRename(mongoStores, user, accountInfo);
      }

      await requireOwnInstallation(github, installationId, accountInfo.id);
      user = await syncUser(
        mongoStores,
        github.rest,
        installationId,
        accountInfo,
      );
      return user;
    }

    default:
      throw new Error(`Account type not supported ${accountInfo.type}`);
  }
};
