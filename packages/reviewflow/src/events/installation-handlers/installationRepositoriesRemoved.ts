import type { AccountType } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { deleteRepositoryData } from "../repository-handlers/utils/deleteRepositoryData.ts";
import { updateSlackHomesOfAccount } from "../repository-handlers/utils/updateSlackHomesOfAccount.ts";

/**
 * Also the event github delivers when a repository is deleted on an
 * installation limited to selected repositories.
 */
export default function installationRepositoriesRemoved(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("installation_repositories.removed", async (context) => {
    const results = await Promise.all(
      context.payload.repositories_removed.map((repository) =>
        deleteRepositoryData({
          mongoStores: appContext.mongoStores,
          repositoryId: repository.id,
        }),
      ),
    );

    const account = context.payload.installation.account;
    if (account && results.some(({ hadOpenPrs }) => hadOpenPrs)) {
      await updateSlackHomesOfAccount(appContext, context.octokit.rest, {
        id: account.id,
        type: (account as { type?: string }).type as AccountType,
      });
    }
  });
}
