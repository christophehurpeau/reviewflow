import type { AccountInfo, AccountType, MongoStores } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext";
import { deleteAccountContext } from "../../context/accountContext.ts";
import { deleteRepoContext } from "../../context/repoContext.ts";
import { resyncOrg } from "../account-handlers/actions/resyncOrg.ts";
import { syncUser } from "../account-handlers/actions/syncUser.ts";
import type { ProbotEvent } from "../probot-types.ts";

/**
 * The app no longer receives any event for this account, its pull requests
 * would otherwise stay in the webapp forever.
 */
const deleteAccountRepositoriesData = async (
  mongoStores: MongoStores,
  accountId: number,
): Promise<void> => {
  const repositories = await mongoStores.repositories.findAll({
    "account.id": accountId,
  });

  await Promise.all(
    repositories.map((repository) => deleteRepoContext(repository._id)),
  );

  // by account rather than by repository, so documents orphaned by a missed
  // transfer are removed too
  await Promise.all([
    mongoStores.repositoryImports.deleteMany({ "account.id": accountId }),
    mongoStores.labelsSyncs.deleteMany({ "account.id": accountId }),
    mongoStores.prs.deleteMany({ "account.id": accountId }),
    mongoStores.labels.deleteMany({ "account.id": accountId }),
    mongoStores.notifications.deleteMany({ "account.id": accountId }),
    mongoStores.repositories.deleteMany({ "account.id": accountId }),
  ]);
};

const resyncAccount = async (
  appContext: AppContext,
  octokit: ProbotEvent<"installation">["octokit"],
  installationId: number,
  accountInfo: AccountInfo,
): Promise<void> => {
  if (accountInfo.type === "Organization") {
    await resyncOrg(
      appContext.mongoStores,
      octokit,
      installationId,
      accountInfo,
    );
  } else {
    await syncUser(
      appContext.mongoStores,
      octokit.rest,
      installationId,
      accountInfo,
    );
  }
};

/** an account installed then uninstalled before any event has no document */
const allowNotFound = { allowNotFound: true } as const;

const markAccountUninstalled = async (
  mongoStores: MongoStores,
  accountInfo: AccountInfo,
): Promise<void> => {
  if (accountInfo.type === "Organization") {
    await mongoStores.orgs.partialUpdateByKey(
      accountInfo.id,
      { $set: { status: "deleted" }, $unset: { installationId: true } },
      undefined,
      allowNotFound,
    );
  } else {
    await mongoStores.users.partialUpdateByKey(
      accountInfo.id,
      { $set: { status: "deleted" }, $unset: { installationId: true } },
      undefined,
      allowNotFound,
    );
  }
  deleteAccountContext(accountInfo.id);
};

export default function installation(
  app: Probot,
  appContext: AppContext,
): void {
  /* https://developer.github.com/webhooks/event-payloads/#installation */
  // keep track of installations to know which organizations updated permissions

  app.on("installation", async (context) => {
    const payload = context.payload;
    const account = payload.installation.account;
    if (!account) return;
    const accountInfo: AccountInfo = {
      id: account.id,
      login: (account as any).login as string,
      type: (account as any).type as AccountType,
    };
    await appContext.mongoStores.installationsEvents.insertOne({
      installationId: payload.installation.id,
      account: {
        id: accountInfo.id,
        login: accountInfo.login,
        type: accountInfo.type as AccountType,
      },
      action: payload.action,
      sender: {
        id: payload.sender.id,
        login: payload.sender.login,
        type: payload.sender.type as AccountType,
      },
      data: payload.installation,
    });

    // no membership event reaches a deleted or suspended installation: the
    // members removed meanwhile are caught up as soon as events come back
    switch (payload.action) {
      case "created":
        await resyncAccount(
          appContext,
          context.octokit,
          payload.installation.id,
          accountInfo,
        );
        await appContext.repositoryImports.enqueue({
          installationId: payload.installation.id,
          account: {
            id: accountInfo.id,
            login: accountInfo.login,
            type: accountInfo.type as AccountType,
          },
          sender: {
            id: payload.sender.id,
            login: payload.sender.login,
            type: payload.sender.type,
          },
          repositories: payload.repositories ?? [],
        });
        break;
      case "unsuspend":
        await resyncAccount(
          appContext,
          context.octokit,
          payload.installation.id,
          accountInfo,
        );
        break;
      case "suspend":
        if (accountInfo.type === "Organization") {
          await appContext.mongoStores.orgs.partialUpdateByKey(
            accountInfo.id,
            { $set: { status: "suspended" } },
            undefined,
            allowNotFound,
          );
        } else {
          await appContext.mongoStores.users.partialUpdateByKey(
            accountInfo.id,
            { $set: { status: "suspended" } },
            undefined,
            allowNotFound,
          );
        }
        break;
      case "deleted":
        await markAccountUninstalled(appContext.mongoStores, accountInfo);
        await deleteAccountRepositoriesData(appContext.mongoStores, account.id);
        break;
      case "new_permissions_accepted":
        break;
      default:
        break;
    }
  });
}
