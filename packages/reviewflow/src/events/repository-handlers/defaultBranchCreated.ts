import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { obtainRepoContext } from "../../context/repoContext.ts";
import { refreshRepositorySettings } from "../../utils/github/repo/refreshRepositorySettings.ts";

/**
 * The settings of a repository read while it was empty have no default
 * branch, and github sends no `repository.edited` when the first push creates
 * it.
 */
export default function defaultBranchCreated(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("push", async (context) => {
    const { created, ref, repository } = context.payload;
    if (!created || ref !== `refs/heads/${repository.default_branch}`) return;

    const repoContext = await obtainRepoContext(appContext, context);
    if (repoContext.settings.defaultBranch !== null) return;

    await refreshRepositorySettings(context, repoContext);
  });
}
