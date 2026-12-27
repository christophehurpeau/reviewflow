import type { MongoStores, RepositoryImport } from "@reviewflow/core";
import type { Probot, ProbotOctokit } from "probot";
import type { RestEndpointMethodTypes } from "../octokit.ts";

export type InstallationOctokit = InstanceType<typeof ProbotOctokit>;

export type ImportedRepository =
  RestEndpointMethodTypes["repos"]["get"]["response"]["data"];

export type ImportedPullRequest =
  RestEndpointMethodTypes["pulls"]["get"]["response"]["data"];

export interface RepositoryImportHandlers {
  /** stores the repository, and tells whether reviewflow ignores it */
  storeRepository: (
    octokit: InstallationOctokit,
    job: RepositoryImport,
    repository: ImportedRepository,
  ) => Promise<{ shouldIgnore: boolean }>;
  importPullRequest: (
    octokit: InstallationOctokit,
    job: RepositoryImport,
    repository: ImportedRepository,
    pullRequest: ImportedPullRequest,
  ) => Promise<void>;
}

export interface RunRepositoryImportStepOptions extends RepositoryImportHandlers {
  mongoStores: MongoStores;
  job: RepositoryImport;
  auth: (installationId: number) => Promise<InstallationOctokit>;
  log: Probot["log"];
}

/**
 * Between two steps of the same installation. Each pull request imported
 * creates content (the reviewflow comment, the body, a status), which github
 * caps at 80 requests a minute and 500 an hour, shared with the live events:
 * a step a minute leaves them most of it.
 */
export const stepIntervalMs = 60_000;

/** the share of the installation's hourly rate limit the import never spends */
export const rateLimitReserveRatio = 0.5;

export const maxAttempts = 5;

export const suspendedRetryMs = 60 * 60_000;

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

const nullIfNotFound = <T>(promise: Promise<T>): Promise<T | null> =>
  promise.catch((error: unknown) => {
    if (isNotFound(error)) return null;
    throw error;
  });

export type InstallationState = "current" | "gone" | "suspended";

/**
 * An account with no document yet is current: the first event of an
 * installation may come before it is stored.
 */
export const readInstallationState = async (
  mongoStores: Pick<MongoStores, "orgs" | "users">,
  job: Pick<RepositoryImport, "account" | "installationId">,
): Promise<InstallationState> => {
  const account =
    job.account.type === "Organization"
      ? await mongoStores.orgs.findByKey(job.account.id)
      : await mongoStores.users.findByKey(job.account.id);
  if (!account) return "current";
  if (account.status === "deleted") return "gone";
  if (
    account.installationId !== undefined &&
    account.installationId !== job.installationId
  ) {
    return "gone";
  }
  return account.status === "suspended" ? "suspended" : "current";
};

/** `null` while the installation's rate limit is over the reserve */
export const readRateLimitResumeAt = async (
  octokit: InstallationOctokit,
): Promise<Date | null> => {
  const { data } = await octokit.rest.rateLimit.get();
  const { limit, remaining, reset } = data.resources.core;
  if (remaining >= limit * rateLimitReserveRatio) return null;
  return new Date(reset * 1000);
};

/** every job of the installation waits, at least until `until` */
export const postponeInstallation = (
  mongoStores: MongoStores,
  installationId: number,
  until: Date,
): Promise<void> =>
  mongoStores.repositoryImports.partialUpdateMany(
    { installationId },
    { $max: { nextAttemptAt: until } },
  );

const deleteJob = (
  mongoStores: MongoStores,
  job: RepositoryImport,
): Promise<void> => mongoStores.repositoryImports.deleteMany({ _id: job._id });

/**
 * By id: the name the job was given with may have been renamed since. `null`
 * when the installation no longer reaches it.
 */
export const fetchRepository = async (
  octokit: InstallationOctokit,
  repositoryId: number,
): Promise<ImportedRepository | null> => {
  const response = await nullIfNotFound(
    octokit.request("GET /repositories/{repository_id}", {
      repository_id: repositoryId,
    }),
  );
  return response ? (response.data as ImportedRepository) : null;
};

const findStoredPrNumbers = async (
  mongoStores: MongoStores,
  repositoryId: number,
  numbers: number[],
): Promise<Set<number>> => {
  const stored = await mongoStores.prs.findAll({
    "repo.id": repositoryId,
    "pr.number": { $in: numbers },
  });
  return new Set(stored.map(({ pr }) => pr.number));
};

/** the pull requests opened since are imported by their own events */
const importRepository = async (
  options: RunRepositoryImportStepOptions,
  octokit: InstallationOctokit,
  repository: ImportedRepository,
): Promise<void> => {
  const { mongoStores, job } = options;
  const { shouldIgnore } = await options.storeRepository(
    octokit,
    job,
    repository,
  );
  if (shouldIgnore) {
    await deleteJob(mongoStores, job);
    return;
  }

  const openPullRequests = await octokit.paginate(octokit.rest.pulls.list, {
    owner: repository.owner.login,
    repo: repository.name,
    state: "open",
    per_page: 100,
  });
  const openPrNumbers = openPullRequests.map(({ number }) => number);
  const storedPrNumbers = await findStoredPrNumbers(
    mongoStores,
    job._id,
    openPrNumbers,
  );
  const pendingPrNumbers = openPrNumbers.filter(
    (number) => !storedPrNumbers.has(number),
  );

  if (pendingPrNumbers.length === 0) {
    await deleteJob(mongoStores, job);
    return;
  }

  await mongoStores.repositoryImports.partialUpdateByKey(
    job._id,
    {
      $set: {
        fullName: repository.full_name,
        pendingPrNumbers,
        attempts: 0,
      },
    },
    undefined,
    { allowNotFound: true },
  );
};

/** a pull request also stored by one of its events meanwhile is left as is */
const importNextPullRequest = async (
  options: RunRepositoryImportStepOptions,
  octokit: InstallationOctokit,
  repository: ImportedRepository,
  [prNumber, ...remainingPrNumbers]: number[],
): Promise<void> => {
  const { mongoStores, job } = options;

  if (prNumber !== undefined) {
    const storedPr = await mongoStores.prs.findOne({
      "repo.id": job._id,
      "pr.number": prNumber,
    });
    const pullRequest = storedPr
      ? null
      : await nullIfNotFound(
          octokit.rest.pulls
            .get({
              owner: repository.owner.login,
              repo: repository.name,
              pull_number: prNumber,
            })
            .then(({ data }) => data),
        );
    if (pullRequest?.state === "open") {
      await options.importPullRequest(octokit, job, repository, pullRequest);
    }
  }

  if (remainingPrNumbers.length === 0) {
    await deleteJob(mongoStores, job);
    return;
  }

  await mongoStores.repositoryImports.partialUpdateByKey(
    job._id,
    { $set: { pendingPrNumbers: remainingPrNumbers, attempts: 0 } },
    undefined,
    { allowNotFound: true },
  );
};

/**
 * Past `maxAttempts`, the pull request that keeps failing is given up, or the
 * whole job while the repository itself is not stored yet.
 */
const recordFailure = async (
  { mongoStores, job, log }: RunRepositoryImportStepOptions,
  error: unknown,
): Promise<void> => {
  const attempts = job.attempts + 1;
  const pendingPrNumbers = job.pendingPrNumbers ?? [];
  log.error(
    {
      error,
      repositoryId: job._id,
      fullName: job.fullName,
      prNumber: pendingPrNumbers[0],
      attempts,
    },
    `repository import failed: ${(error as Error | undefined)?.message}`,
  );

  if (attempts < maxAttempts) {
    await mongoStores.repositoryImports.partialUpdateByKey(
      job._id,
      {
        $set: {
          attempts,
          nextAttemptAt: new Date(Date.now() + stepIntervalMs * 2 ** attempts),
        },
      },
      undefined,
      { allowNotFound: true },
    );
    return;
  }

  const [, ...remainingPrNumbers] = pendingPrNumbers;
  if (job.pendingPrNumbers === null || remainingPrNumbers.length === 0) {
    await deleteJob(mongoStores, job);
    return;
  }
  await mongoStores.repositoryImports.partialUpdateByKey(
    job._id,
    { $set: { pendingPrNumbers: remainingPrNumbers, attempts: 0 } },
    undefined,
    { allowNotFound: true },
  );
};

const runStep = async (
  options: RunRepositoryImportStepOptions,
  octokit: InstallationOctokit,
): Promise<void> => {
  const { mongoStores, job } = options;
  const repository = await fetchRepository(octokit, job._id);
  // archived: read-only on github, and kept without its pull requests.
  // transferred: the installation of the job is not its new owner's
  if (
    !repository ||
    repository.archived ||
    repository.owner.id !== job.account.id
  ) {
    await deleteJob(mongoStores, job);
    return;
  }

  if (job.pendingPrNumbers === null) {
    await importRepository(options, octokit, repository);
  } else {
    await importNextPullRequest(
      options,
      octokit,
      repository,
      job.pendingPrNumbers,
    );
  }
};

/**
 * Runs one step of a job that is due: the repository first, then one of its
 * open pull requests at a time. Every job of the installation then waits
 * `stepIntervalMs`, or until the rate limit resets when it is under the reserve.
 */
export const runRepositoryImportStep = async (
  options: RunRepositoryImportStepOptions,
): Promise<void> => {
  const { mongoStores, job, log } = options;

  const installationState = await readInstallationState(mongoStores, job);
  if (installationState === "gone") {
    await deleteJob(mongoStores, job);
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
        "repository import paused until the rate limit resets",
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
