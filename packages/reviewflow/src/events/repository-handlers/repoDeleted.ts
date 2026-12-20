import type { AccountType } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { deleteRepositoryData } from "./utils/deleteRepositoryData.ts";
import { updateSlackHomesOfAccount } from "./utils/updateSlackHomesOfAccount.ts";

/**
 * Registered without `createRepositoryHandler`: obtaining the account context
 * calls the github api for teams and slack, and creates account documents,
 * none of which deleting by repository id needs.
 */
export default function repoDeleted(app: Probot, appContext: AppContext): void {
  app.on("repository.deleted", async (context) => {
    const { repository } = context.payload;
    const { hadOpenPrs } = await deleteRepositoryData({
      mongoStores: appContext.mongoStores,
      repositoryId: repository.id,
    });

    if (hadOpenPrs) {
      await updateSlackHomesOfAccount(appContext, context.octokit.rest, {
        id: repository.owner.id,
        type: repository.owner.type as AccountType,
      });
    }
  });
}
