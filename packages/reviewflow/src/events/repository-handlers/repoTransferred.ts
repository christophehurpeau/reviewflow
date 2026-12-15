import type { Probot } from "probot";
import { disableSyncsWithRepository } from "../../account-options/syncRepositoryPush.ts";
import type { AppContext } from "../../context/AppContext.ts";
import { deleteRepoContext } from "../../context/repoContext.ts";
import { createRepositoryHandler } from "./utils/createRepositoryHandler.ts";
import { updateRepositoryAccount } from "./utils/updateRepositoryAccount.ts";

export default function repoTransferred(
  app: Probot,
  appContext: AppContext,
): void {
  createRepositoryHandler(
    app,
    appContext,
    "repository.transferred",
    async (context, accountContext): Promise<void> => {
      const repo = context.payload.repository;

      // the cached context holds the previous account context (config, slack,
      // teams). Dropped first so that a pull request inserted through it before
      // the drop is listed and moved by `updateRepositoryAccount`.
      await deleteRepoContext(repo.id);

      await updateRepositoryAccount({
        mongoStores: appContext.mongoStores,
        repositoryId: repo.id,
        repoName: repo.name,
        fullName: repo.full_name,
        account: accountContext.accountEmbed,
      });

      // kept for the new owner: a late event must not disable a sync it
      // enabled since
      await disableSyncsWithRepository(appContext.mongoStores, {
        repositoryId: repo.id,
        reason: `${repo.full_name} was transferred to another account`,
        keptAccountId: accountContext.accountEmbed.id,
      });
    },
  );
}
