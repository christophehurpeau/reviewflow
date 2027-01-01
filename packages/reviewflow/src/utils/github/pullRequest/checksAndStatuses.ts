import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type {
  ChecksAndStatuses,
  ReviewflowPr,
  StoredCheckRun,
  StoredCommitStatus,
} from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { PullRequestData } from "../../../events/pr-handlers/utils/PullRequestData";
import { checkIsHeadOfAnotherPullRequest } from "../../../events/pr-handlers/utils/checkIsHeadOfAnotherPullRequest.ts";
import type { ProbotEvent } from "../../../events/probot-types";

interface CheckRunLike {
  name: string;
  status: string;
  conclusion: string | null;
  completed_at: string | null;
  details_url: string | null;
  output: { title: string | null };
  check_suite: { id?: number } | null;
}

interface CommitStatusLike {
  context: string;
  state: string;
  description: string | null;
  target_url: string | null;
}

/**
 * The check suite stays the same on "re-run failed jobs", the check run id
 * changes. Each run of a workflow has its own suite: see
 * `findReplacedCheckRunKeys` for two runs of one workflow on a commit.
 */
export const getCheckRunKey = (checkRun: CheckRunLike): string =>
  `${checkRun.check_suite?.id}_${checkRun.name}`.replace(/[\s.]/g, "_");

export const getCommitStatusKey = (status: CommitStatusLike): string =>
  status.context.replace(/[\s.]/g, "_");

export const toStoredCheckRun = (checkRun: CheckRunLike): StoredCheckRun => ({
  name: checkRun.name,
  status: checkRun.status as StoredCheckRun["status"],
  conclusion: checkRun.conclusion as StoredCheckRun["conclusion"],
  completed_at: checkRun.completed_at,
  title: checkRun.output.title,
  details_url: checkRun.details_url,
});

export const toStoredCommitStatus = (
  status: CommitStatusLike,
): StoredCommitStatus => ({
  context: status.context,
  state: status.state,
  description: status.description,
  target_url: status.target_url,
});

export const isSameStoredRecord = <T extends object>(
  stored: T | undefined,
  received: T,
): boolean =>
  stored !== undefined &&
  (Object.keys(received) as (keyof T)[]).every(
    (key) => stored[key] === received[key],
  );

const PER_PAGE = 100;

const readAllPages = async <Item>(
  readPage: (page?: number) => Promise<Item[]>,
): Promise<Item[]> => {
  const items = await readPage();
  for (let page = 2; items.length === (page - 1) * PER_PAGE; page++) {
    items.push(...(await readPage(page)));
  }
  return items;
};

const getCheckSuiteIdFromKey = (key: string): number =>
  Number(key.slice(0, key.indexOf("_")));

const isCancelledWithNamesake = (
  checksConclusionRecord: ChecksAndStatuses["checksConclusionRecord"],
  key: string,
): boolean => {
  const { name, conclusion } = checksConclusionRecord[key]!;
  return (
    conclusion === "cancelled" &&
    Object.entries(checksConclusionRecord).some(
      ([otherKey, other]) => otherKey !== key && other.name === name,
    )
  );
};

const isRefusedError = (error: unknown): boolean =>
  error instanceof Error &&
  "status" in error &&
  (error.status === 403 || error.status === 404);

const readWorkflowRunsBySuiteId = async <Name extends EmitterWebhookEventName>(
  context: ProbotEvent<Name>,
  headSha: string,
) => {
  try {
    const workflowRuns = await readAllPages(async (page) => {
      const { data } =
        await context.octokit.rest.actions.listWorkflowRunsForRepo(
          context.repo({ head_sha: headSha, per_page: PER_PAGE, page }),
        );
      return data.workflow_runs;
    });
    return new Map(workflowRuns.map((run) => [run.check_suite_id, run]));
  } catch (error) {
    if (isRefusedError(error)) {
      context.log.info(
        { ...context.repo(), headSha },
        "not allowed to read the workflow runs, cancelled checks are kept",
      );
    } else {
      context.log.warn(
        { err: error, ...context.repo(), headSha },
        "failed to read the workflow runs, cancelled checks are kept",
      );
    }
    return undefined;
  }
};

type WorkflowRun =
  NonNullable<
    Awaited<ReturnType<typeof readWorkflowRunsBySuiteId>>
  > extends Map<unknown, infer Run>
    ? Run
    : never;

const isNewerRunOfSameWorkflow = (
  run: WorkflowRun,
  cancelledRun: WorkflowRun,
): boolean => {
  if (
    run.workflow_id !== cancelledRun.workflow_id ||
    run.event !== cancelledRun.event ||
    run.head_branch !== cancelledRun.head_branch
  ) {
    return false;
  }
  // a run cancelled when re-run is not replaced by those started before, and
  // two runs can start in the same second
  const startedAt = Date.parse(run.run_started_at ?? "");
  const cancelledStartedAt = Date.parse(cancelledRun.run_started_at ?? "");
  return (
    startedAt > cancelledStartedAt ||
    (startedAt === cancelledStartedAt &&
      run.run_number > cancelledRun.run_number)
  );
};

/**
 * "Re-run failed jobs" makes a run newer while the jobs it does not run again
 * keep their old result: only what was still to come when the check was
 * cancelled replaces it. Unknown dates do not.
 */
const isUnfinishedOrCompletedAfter = (
  check: StoredCheckRun,
  cancelledCheck: StoredCheckRun,
): boolean =>
  check.conclusion === null ||
  Date.parse(check.completed_at ?? "") >
    Date.parse(cancelledCheck.completed_at ?? "");

interface StoredPullRequest {
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
}

interface FindReplacedCheckRunKeysOptions<
  Name extends EmitterWebhookEventName,
> extends StoredPullRequest {
  context: ProbotEvent<Name>;
  headSha: string;
  checksConclusionRecord: ChecksAndStatuses["checksConclusionRecord"];
}

/**
 * Keys of the cancelled checks that a newer run of the same workflow, for the
 * same event and branch, has on the same commit: the newer check is the one
 * that counts. A newer run that skipped the check tells nothing of it.
 *
 * A check names neither its workflow nor its event, and another workflow can
 * have a check of the same name: the runs are asked to GitHub, only when a
 * cancelled check has a namesake. On a private repository this takes the
 * `actions: read` permission: without it, every cancelled check is kept.
 *
 * They are kept as well when another open pull request has the same head: each
 * has its own runs, on its own merge commit, and nothing tells them apart.
 */
export const findReplacedCheckRunKeys = async <
  Name extends EmitterWebhookEventName,
>({
  context,
  appContext,
  reviewflowPr,
  headSha,
  checksConclusionRecord,
}: FindReplacedCheckRunKeysOptions<Name>): Promise<string[]> => {
  const cancelledKeys = Object.keys(checksConclusionRecord).filter((key) =>
    isCancelledWithNamesake(checksConclusionRecord, key),
  );
  if (cancelledKeys.length === 0) return [];

  const runBySuiteId = await readWorkflowRunsBySuiteId(context, headSha);
  if (!runBySuiteId) return [];
  const getRun = (key: string): WorkflowRun | undefined =>
    runBySuiteId.get(getCheckSuiteIdFromKey(key));

  const replacedKeys = cancelledKeys.filter((cancelledKey) => {
    const cancelledCheck = checksConclusionRecord[cancelledKey]!;
    const cancelledRun = getRun(cancelledKey);
    if (!cancelledRun) return false;

    return Object.entries(checksConclusionRecord).some(([key, check]) => {
      const run = getRun(key);
      return (
        run !== undefined &&
        check.name === cancelledCheck.name &&
        check.conclusion !== "skipped" &&
        isNewerRunOfSameWorkflow(run, cancelledRun) &&
        isUnfinishedOrCompletedAfter(check, cancelledCheck)
      );
    });
  });
  if (replacedKeys.length === 0) return [];

  return (await checkIsHeadOfAnotherPullRequest(
    appContext,
    reviewflowPr,
    headSha,
  ))
    ? []
    : replacedKeys;
};

export const getChecksAndStatusesForPullRequest = async <
  Name extends EmitterWebhookEventName,
>(
  context: ProbotEvent<Name>,
  pr: PullRequestData,
  storedPullRequest: StoredPullRequest,
): Promise<ChecksAndStatuses> => {
  const ref = pr.head.sha;
  const [checkRuns, statuses] = await Promise.all([
    readAllPages(async (page) => {
      const { data } = await context.octokit.rest.checks.listForRef(
        context.repo({ ref, per_page: PER_PAGE, page }),
      );
      return data.check_runs;
    }),
    readAllPages(async (page) => {
      const { data } = await context.octokit.rest.repos.getCombinedStatusForRef(
        context.repo({ ref, per_page: PER_PAGE, page }),
      );
      return data.statuses;
    }),
  ]);

  const checksConclusionRecord = Object.fromEntries(
    checkRuns
      .filter((checkRun) => checkRun.name !== process.env.REVIEWFLOW_NAME)
      .map((checkRun) => [
        getCheckRunKey(checkRun),
        toStoredCheckRun(checkRun),
      ]),
  );
  const statusesConclusionRecord = Object.fromEntries(
    statuses
      .filter((status) => status.context !== process.env.REVIEWFLOW_NAME)
      .map((status) => [
        getCommitStatusKey(status),
        toStoredCommitStatus(status),
      ]),
  );

  for (const key of await findReplacedCheckRunKeys({
    ...storedPullRequest,
    context,
    headSha: ref,
    checksConclusionRecord,
  })) {
    // oxlint-disable-next-line typescript/no-dynamic-delete
    delete checksConclusionRecord[key];
  }

  return { checksConclusionRecord, statusesConclusionRecord };
};
