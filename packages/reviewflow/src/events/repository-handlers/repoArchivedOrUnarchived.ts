import type { Probot } from "probot";
import { disableSyncsWithRepository } from "../../account-options/syncRepositoryPush.ts";
import type { AppContext } from "../../context/AppContext.ts";
import { setRepositoryArchived } from "./utils/setRepositoryArchived.ts";

/**
 * Registered without `createRepositoryHandler`: obtaining the account context
 * calls the github api for teams and slack, and creates account documents,
 * none of which flagging by repository id needs.
 */
export default function repoArchivedOrUnarchived(
  app: Probot,
  appContext: AppContext,
): void {
  app.on(["repository.archived", "repository.unarchived"], async (context) => {
    const { action, repository } = context.payload;
    await setRepositoryArchived({
      mongoStores: appContext.mongoStores,
      repositoryId: repository.id,
      archived: action === "archived",
    });

    // an archived repository takes no commit: unarchiving it does not restart
    // the sync, an owner enables it again
    if (action === "archived") {
      await disableSyncsWithRepository(appContext.mongoStores, {
        repositoryId: repository.id,
        reason: `${repository.full_name} was archived`,
      });
    }
  });
}
