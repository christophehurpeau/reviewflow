import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type {
  ChecksAndStatuses,
  StoredCheckRun,
  StoredCommitStatus,
} from "@reviewflow/core";
import type { PullRequestData } from "../../../events/pr-handlers/utils/PullRequestData";
import type { ProbotEvent } from "../../../events/probot-types";

interface CheckRunLike {
  name: string;
  status: string;
  conclusion: string | null;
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

/**
 * Keys of the cancelled checks that a newer run of the same workflow, for the
 * same event and branch, has on the same commit: the newer check is the one
 * that counts. A newer run that skipped the check tells nothing of it.
 *
 * A check names neither its workflow nor its event, and another workflow can
 * have a check of the same name: the runs are asked to GitHub, only when a
 * cancelled check has a namesake. On a private repository this takes the
 * `actions: read` permission: without it, every cancelled check is kept.
 */
export const findReplacedCheckRunKeys = async <
  Name extends EmitterWebhookEventName,
>(
  context: ProbotEvent<Name>,
  headSha: string,
  checksConclusionRecord: ChecksAndStatuses["checksConclusionRecord"],
): Promise<string[]> => {
  const cancelledKeys = Object.keys(checksConclusionRecord).filter((key) =>
    isCancelledWithNamesake(checksConclusionRecord, key),
  );
  if (cancelledKeys.length === 0) return [];

  try {
    const workflowRuns = await readAllPages(async (page) => {
      const { data } =
        await context.octokit.rest.actions.listWorkflowRunsForRepo(
          context.repo({ head_sha: headSha, per_page: PER_PAGE, page }),
        );
      return data.workflow_runs;
    });
    const runBySuiteId = new Map(
      workflowRuns.map((run) => [run.check_suite_id, run]),
    );
    const getRun = (key: string) =>
      runBySuiteId.get(getCheckSuiteIdFromKey(key));

    return cancelledKeys.filter((cancelledKey) => {
      const cancelledRun = getRun(cancelledKey);
      if (!cancelledRun) return false;
      const startedAt = Date.parse(cancelledRun.run_started_at ?? "");

      return Object.entries(checksConclusionRecord).some(([key, check]) => {
        if (
          check.name !== checksConclusionRecord[cancelledKey]!.name ||
          check.conclusion === "skipped"
        ) {
          return false;
        }
        const run = getRun(key);
        if (
          run?.workflow_id !== cancelledRun.workflow_id ||
          run.event !== cancelledRun.event ||
          run.head_branch !== cancelledRun.head_branch
        ) {
          return false;
        }
        // a run cancelled when re-run is not replaced by those started before,
        // and two runs can start in the same second
        const otherStartedAt = Date.parse(run.run_started_at ?? "");
        return (
          otherStartedAt > startedAt ||
          (otherStartedAt === startedAt &&
            run.run_number > cancelledRun.run_number)
        );
      });
    });
  } catch (error) {
    context.log.warn(
      { err: error, ...context.repo(), headSha },
      "failed to read the workflow runs, cancelled checks are kept",
    );
    return [];
  }
};

export const getChecksAndStatusesForPullRequest = async <
  Name extends EmitterWebhookEventName,
>(
  context: ProbotEvent<Name>,
  pr: PullRequestData,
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

  for (const key of await findReplacedCheckRunKeys(
    context,
    ref,
    checksConclusionRecord,
  )) {
    // oxlint-disable-next-line typescript/no-dynamic-delete
    delete checksConclusionRecord[key];
  }

  return { checksConclusionRecord, statusesConclusionRecord };
};
