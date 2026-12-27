import type { LabelsSync, MongoStores } from "@reviewflow/core";
import type { Probot } from "probot";
import type {
  ImportedRepository,
  InstallationOctokit,
} from "../repository-import/runRepositoryImportStep.ts";
import {
  fetchRepository,
  readInstallationState,
  readRateLimitResumeAt,
  suspendedRetryMs,
} from "../repository-import/runRepositoryImportStep.ts";

export type SyncRepositoryLabels = (
  octokit: InstallationOctokit,
  job: LabelsSync,
  repository: ImportedRepository,
) => Promise<void>;

export interface RunLabelsSyncStepOptions {
  mongoStores: Pick<MongoStores, "labelsSyncs" | "orgs" | "users">;
  job: LabelsSync;
  auth: (installationId: number) => Promise<InstallationOctokit>;
  log: Probot["log"];
  syncRepositoryLabels: SyncRepositoryLabels;
}

/**
 * Between two repositories of the same installation: a step reads the labels
 * of one repository and writes only those that differ, leaving most of the
 * rate limit to the live events.
 */
export const stepIntervalMs = 5000;

export const maxAttempts = 5;

/** every job of the installation waits, at least until `until` */
const postponeInstallation = (
  mongoStores: RunLabelsSyncStepOptions["mongoStores"],
  installationId: number,
  until: Date,
): Promise<void> =>
  mongoStores.labelsSyncs.partialUpdateMany(
    { installationId },
    { $max: { nextAttemptAt: until } },
  );

/** a job enqueued again meanwhile has another `nextAttemptAt`, and is kept */
const deleteJob = ({
  mongoStores,
  job,
}: RunLabelsSyncStepOptions): Promise<void> =>
  mongoStores.labelsSyncs.deleteMany({
    _id: job._id,
    nextAttemptAt: job.nextAttemptAt,
  });

const recordFailure = async (
  options: RunLabelsSyncStepOptions,
  error: unknown,
): Promise<void> => {
  const { mongoStores, job, log } = options;
  const attempts = job.attempts + 1;
  log.error(
    { error, repositoryId: job._id, attempts },
    `labels sync failed: ${(error as Error | undefined)?.message}`,
  );

  if (attempts >= maxAttempts) {
    await deleteJob(options);
    return;
  }
  await mongoStores.labelsSyncs.partialUpdateMany(
    { _id: job._id, nextAttemptAt: job.nextAttemptAt },
    {
      $set: {
        attempts,
        nextAttemptAt: new Date(Date.now() + stepIntervalMs * 4 ** attempts),
      },
    },
  );
};

/**
 * By id: the repository may have been renamed, transferred or archived since
 * the job was enqueued, and its labels are then no longer the account's to
 * sync.
 */
const runStep = async (
  options: RunLabelsSyncStepOptions,
  octokit: InstallationOctokit,
): Promise<void> => {
  const { job } = options;
  const repository = await fetchRepository(octokit, job._id);
  if (
    repository &&
    !repository.archived &&
    repository.owner.id === job.account.id
  ) {
    await options.syncRepositoryLabels(octokit, job, repository);
  }
  await deleteJob(options);
};

/**
 * Syncs the labels of the repository of a due job. Every job of the
 * installation then waits `stepIntervalMs`, or until the rate limit resets
 * when it is under the reserve.
 */
export const runLabelsSyncStep = async (
  options: RunLabelsSyncStepOptions,
): Promise<void> => {
  const { mongoStores, job, log } = options;

  const installationState = await readInstallationState(mongoStores, job);
  if (installationState === "gone") {
    await deleteJob(options);
    return;
  }
  if (installationState === "suspended") {
    await postponeInstallation(
      mongoStores,
      job.installationId,
      new Date(Date.now() + suspendedRetryMs),
    );
    return;
  }

  try {
    const octokit = await options.auth(job.installationId);

    const resumeAt = await readRateLimitResumeAt(octokit);
    if (resumeAt) {
      log.info(
        { installationId: job.installationId, resumeAt },
        "labels sync paused until the rate limit resets",
      );
      await postponeInstallation(mongoStores, job.installationId, resumeAt);
      return;
    }

    await runStep(options, octokit);
  } catch (error: unknown) {
    await recordFailure(options, error);
  }

  await postponeInstallation(
    mongoStores,
    job.installationId,
    new Date(Date.now() + stepIntervalMs),
  );
};
