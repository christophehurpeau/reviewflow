import type { Probot } from "probot";
import { handleSyncRepositoryPush } from "../../account-options/syncRepositoryPush.ts";
import type { AppContext } from "../../context/AppContext.ts";

/**
 * Registered without `createRepositoryHandler`: the sync is looked up by
 * repository id, and the account it belongs to may not be the payload's.
 */
export default function syncRepositoryPushed(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("push", async (context) => {
    const { payload } = context;
    const { repository, sender } = payload;
    if (!repository.owner || payload.deleted) return;

    await handleSyncRepositoryPush({
      mongoStores: appContext.mongoStores,
      octokit: context.octokit,
      log: context.log,
      push: {
        ref: payload.ref,
        before: payload.before,
        after: payload.after,
        forced: payload.forced,
        repository: {
          id: repository.id,
          name: repository.name,
          full_name: repository.full_name,
          private: repository.private,
          default_branch: repository.default_branch,
          owner: { id: repository.owner.id, login: repository.owner.login },
        },
        sender: sender && {
          id: sender.id,
          login: sender.login,
          type: sender.type,
        },
        pusher: { name: payload.pusher.name },
      },
    });
  });
}
