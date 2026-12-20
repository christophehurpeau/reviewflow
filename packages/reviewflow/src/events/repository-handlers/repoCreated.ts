import type { AccountType } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";

/**
 * For an installation given all the repositories of its account: github does
 * not document whether a new one also sends `installation_repositories.added`.
 * Receiving both only starts the import over.
 */
export default function repoCreated(app: Probot, appContext: AppContext): void {
  app.on("repository.created", async (context) => {
    const { installation, repository, sender } = context.payload;
    if (!installation) return;

    await appContext.repositoryImports.enqueue({
      installationId: installation.id,
      account: {
        id: repository.owner.id,
        login: repository.owner.login,
        type: repository.owner.type as AccountType,
      },
      sender: { id: sender.id, login: sender.login, type: sender.type },
      repositories: [repository],
    });
  });
}
