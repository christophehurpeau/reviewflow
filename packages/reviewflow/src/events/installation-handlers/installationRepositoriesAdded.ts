import type { AccountType } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";

export default function installationRepositoriesAdded(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("installation_repositories.added", async (context) => {
    const { installation, repositories_added, sender } = context.payload;
    const account = installation.account;
    if (!account) return;

    await appContext.repositoryImports.enqueue({
      installationId: installation.id,
      account: {
        id: account.id,
        login: (account as { login: string }).login,
        type: (account as { type: string }).type as AccountType,
      },
      sender: { id: sender.id, login: sender.login, type: sender.type },
      repositories: repositories_added,
    });
  });
}
