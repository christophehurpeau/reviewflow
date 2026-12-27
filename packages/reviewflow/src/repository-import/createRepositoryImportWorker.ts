import type { EmitterWebhookEvent } from "@octokit/webhooks";
import type { MongoStores, RepositoryImport } from "@reviewflow/core";
import type { Probot } from "probot";
import { Context } from "probot";
import { checkSyncRepositoryFile } from "../account-options/checkSyncRepositoryFile.ts";
import type { AppContext } from "../context/AppContext.ts";
import { obtainRepoContext } from "../context/repoContext.ts";
import { updateSlackHomeForPr } from "../events/pr-handlers/actions/utils/updateSlackHome.ts";
import type { ProbotEvent } from "../events/probot-types.ts";
import type { RepositoryImportRequest } from "./enqueueRepositoryImports.ts";
import { enqueueRepositoryImports } from "./enqueueRepositoryImports.ts";
import type {
  ImportedRepository,
  InstallationOctokit,
  RepositoryImportHandlers,
} from "./runRepositoryImportStep.ts";
import { runRepositoryImportStep } from "./runRepositoryImportStep.ts";

export interface RepositoryImports {
  enqueue: (request: RepositoryImportRequest) => Promise<void>;
}

export interface RepositoryImportWorker extends RepositoryImports {
  start: (appContext: AppContext) => void;
  stop: () => void;
}

/** after an error outside a step (mongo, github auth), before trying again */
const retryAfterErrorMs = 60_000;

const createRepositoryEvent = (
  octokit: InstallationOctokit,
  log: Probot["log"],
  job: RepositoryImport,
  repository: ImportedRepository,
): ProbotEvent<"repository.created"> =>
  new Context<"repository.created">(
    {
      id: `repository-import-${repository.id}`,
      name: "repository",
      payload: {
        action: "created",
        repository,
        installation: { id: job.installationId },
        sender: job.sender,
      } as unknown as EmitterWebhookEvent<"repository.created">["payload"],
    },
    octokit,
    log,
  ) as unknown as ProbotEvent<"repository.created">;

/**
 * A pull request reviewflow has not seen is brought in as its next event
 * would: replayed as `pull_request.edited`, which stores it, posts the
 * reviewflow comment, and updates the body, the labels and the status.
 */
const createHandlers = (
  probot: Probot,
  appContext: AppContext,
): RepositoryImportHandlers => ({
  storeRepository: async (octokit, job, repository) => {
    const repoContext = await obtainRepoContext(
      appContext,
      createRepositoryEvent(octokit, probot.log, job, repository),
    );
    // its pushes were not received while it was out of the installation
    await checkSyncRepositoryFile(
      {
        mongoStores: appContext.mongoStores,
        octokit,
        accountId: job.account.id,
      },
      { onlyRepositoryId: job._id },
    );
    return { shouldIgnore: repoContext.shouldIgnore };
  },

  importPullRequest: async (octokit, job, repository, pullRequest) => {
    await probot.receive({
      id: `repository-import-${repository.id}-${pullRequest.number}`,
      name: "pull_request",
      payload: {
        action: "edited",
        changes: {},
        number: pullRequest.number,
        pull_request: pullRequest,
        repository,
        installation: { id: job.installationId },
        sender: job.sender,
      },
    } as unknown as EmitterWebhookEvent<"pull_request.edited">);

    // `edited` refreshes the slack homes only when the title or the lint changed
    const repoContext = await obtainRepoContext(
      appContext,
      createRepositoryEvent(octokit, probot.log, job, repository),
    );
    const teamMembers = await repoContext.getMembersForTeams(
      (pullRequest.requested_teams ?? []).map(({ id }) => id),
    );
    updateSlackHomeForPr(repoContext, pullRequest, {
      owners: true,
      requestedReviewers: true,
      requestedTeams: true,
      teamMembers,
    });
  },
});

/**
 * Imports the repositories given to an installation, from the jobs stored in
 * `repositoryImports`: started with the server, it resumes those a restart
 * interrupted. A single bot process runs it.
 */
export const createRepositoryImportWorker = (
  probot: Probot,
  mongoStores: MongoStores,
): RepositoryImportWorker => {
  let handlers: RepositoryImportHandlers | undefined;
  let timer: NodeJS.Timeout | undefined;
  let running = false;
  let wakeRequested = false;

  const schedule = (delayMs: number): void => {
    clearTimeout(timer);
    // oxlint-disable-next-line no-use-before-define
    timer = setTimeout(tick, delayMs);
  };

  const runDueJob = async (): Promise<number | undefined> => {
    const job = await mongoStores.repositoryImports.findOne(
      {},
      { nextAttemptAt: 1 },
    );
    if (!job || !handlers) return undefined;

    const waitMs = job.nextAttemptAt.getTime() - Date.now();
    if (waitMs > 0) return waitMs;

    await runRepositoryImportStep({
      ...handlers,
      mongoStores,
      job,
      auth: (installationId) => probot.auth(installationId),
      log: probot.log,
    });
    return 0;
  };

  const tick = (): void => {
    timer = undefined;
    if (running || !handlers) return;
    running = true;
    wakeRequested = false;

    runDueJob()
      .catch((error: unknown) => {
        probot.log.error(
          { error },
          `repository import worker: ${(error as Error | undefined)?.message}`,
        );
        return retryAfterErrorMs;
      })
      .then((nextDelayMs) => {
        running = false;
        if (!handlers) return;
        if (wakeRequested) schedule(0);
        else if (nextDelayMs !== undefined) schedule(nextDelayMs);
      });
  };

  const wake = (): void => {
    if (running) wakeRequested = true;
    else if (handlers) schedule(0);
  };

  return {
    enqueue: async (request) => {
      if (request.repositories.length === 0) return;
      await enqueueRepositoryImports(mongoStores, request);
      wake();
    },
    start: (appContext) => {
      handlers = createHandlers(probot, appContext);
      wake();
    },
    stop: () => {
      handlers = undefined;
      clearTimeout(timer);
      timer = undefined;
    },
  };
};
