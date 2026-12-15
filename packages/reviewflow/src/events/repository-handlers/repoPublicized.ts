import type { Probot } from "probot";
import { disableSyncsWithRepository } from "../../account-options/syncRepositoryPush.ts";
import type { AppContext } from "../../context/AppContext.ts";

/**
 * Registered without `createRepositoryHandler`: disabling the syncs by
 * repository id needs no account context.
 */
export default function repoPublicized(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("repository.publicized", async (context) => {
    const { repository } = context.payload;
    await disableSyncsWithRepository(appContext.mongoStores, {
      repositoryId: repository.id,
      reason: `${repository.full_name} was made public`,
    });
  });
}
