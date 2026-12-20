import type { EmitterWebhookEvent } from "@octokit/webhooks";
import type { MongoStores } from "@reviewflow/core";
import type { Probot } from "probot";
import { Context } from "probot";
import type { AppContext } from "../context/AppContext.ts";
import { syncRepoContextLabels } from "../context/repoContext.ts";
import type { ProbotEvent } from "../events/probot-types.ts";
import type { SyncRepositoryLabels } from "./runLabelsSyncStep.ts";
import { runLabelsSyncStep } from "./runLabelsSyncStep.ts";

export interface LabelsSyncWorker {
  start: (appContext: AppContext) => void;
  stop: () => void;
}

/**
 * Jobs are enqueued by whoever stores options, which does not reach the
 * worker: it looks for them this often when it has none due.
 */
const idlePollMs = 30_000;

/** after an error outside a step (mongo, github auth), before trying again */
const retryAfterErrorMs = 60_000;

const createSyncRepositoryLabels =
  (probot: Probot, appContext: AppContext): SyncRepositoryLabels =>
  (octokit, job, repository) =>
    syncRepoContextLabels(
      appContext,
      new Context<"repository.edited">(
        {
          id: `labels-sync-${repository.id}`,
          name: "repository",
          payload: {
            action: "edited",
            changes: {},
            repository,
            installation: { id: job.installationId },
            sender: repository.owner,
          } as unknown as EmitterWebhookEvent<"repository.edited">["payload"],
        },
        octokit,
        probot.log,
      ) as unknown as ProbotEvent<"repository.edited">,
    );

/**
 * Syncs the labels of the repositories whose account's labels changed, from
 * the jobs stored in `labelsSyncs`: started with the server, it resumes those
 * a restart interrupted. A single bot process runs it.
 */
export const createLabelsSyncWorker = (
  probot: Probot,
  mongoStores: MongoStores,
): LabelsSyncWorker => {
  let syncRepositoryLabels: SyncRepositoryLabels | undefined;
  let timer: NodeJS.Timeout | undefined;

  const schedule = (delayMs: number): void => {
    clearTimeout(timer);
    // oxlint-disable-next-line no-use-before-define
    timer = setTimeout(tick, delayMs);
  };

  const runDueJob = async (): Promise<number> => {
    const job = await mongoStores.labelsSyncs.findOne({}, { nextAttemptAt: 1 });
    if (!job || !syncRepositoryLabels) return idlePollMs;

    const waitMs = job.nextAttemptAt.getTime() - Date.now();
    if (waitMs > 0) return Math.min(waitMs, idlePollMs);

    await runLabelsSyncStep({
      mongoStores,
      job,
      auth: (installationId) => probot.auth(installationId),
      log: probot.log,
      syncRepositoryLabels,
    });
    return 0;
  };

  const tick = (): void => {
    timer = undefined;
    if (!syncRepositoryLabels) return;

    runDueJob()
      .catch((error: unknown) => {
        probot.log.error(
          { error },
          `labels sync worker: ${(error as Error | undefined)?.message}`,
        );
        return retryAfterErrorMs;
      })
      .then((nextDelayMs) => {
        if (syncRepositoryLabels) schedule(nextDelayMs);
      });
  };

  return {
    start: (appContext) => {
      syncRepositoryLabels = createSyncRepositoryLabels(probot, appContext);
      schedule(0);
    },
    stop: () => {
      syncRepositoryLabels = undefined;
      clearTimeout(timer);
      timer = undefined;
    },
  };
};
