import { toClosedAtSet, toFlowDatesSet } from "@reviewflow/core";
import type { ReviewflowPr } from "@reviewflow/core";
import { toBasicUser } from "../events/pr-handlers/utils/PullRequestData.ts";
import type { OctokitRestCompat, RestEndpointMethodTypes } from "../octokit";
import {
  RateLimitReserveError,
  backfillRepositories,
  isUnderReserve,
  writeRepair,
} from "./backfillRepositories.ts";
import type {
  BackfillOptions,
  RepositoryReport,
  RepositoryRun,
} from "./backfillRepositories.ts";

const pageSize = 100;
/** open for that long without any event: its closing may have been missed */
const inactiveOpenDays = 30;
const dayMs = 24 * 60 * 60 * 1000;

type ListedPullRequest =
  RestEndpointMethodTypes["pulls"]["list"]["response"]["data"][number];

type StoredPr = Pick<
  ReviewflowPr,
  "_id" | "creator" | "flowDates" | "isClosed" | "isMerged" | "pr" | "updated"
>;

interface RestOctokit {
  rest: OctokitRestCompat;
}

export interface BackfillPrFactsReport extends RepositoryReport {
  /** what was written, or would be in a dry run; one document can count in several */
  creators: number;
  flowDates: number;
  /** a closing date, or whether it was merged, unknown until now */
  closings: number;
  /** documents still open here, closed on github */
  missedClosings: number;
}

export type BackfillPrFactsOptions = BackfillOptions<
  RestOctokit,
  BackfillPrFactsReport
>;

/** `null` matches a field that is absent as well */
const buildCandidatesCriteria = (repositoryId: number, now: Date) => ({
  "repo.id": repositoryId,
  $or: [
    { "creator.type": null },
    { "flowDates.createdAt": null },
    { isClosed: true, "flowDates.closedAt": null },
    { isClosed: true, isMerged: { $nin: [true, false] } },
    {
      isClosed: false,
      updated: { $lt: new Date(now.getTime() - inactiveOpenDays * dayMs) },
    },
  ],
});

/** left at the top level of the document by an old bug, instead of `flowDates` */
const strayDatesUnset = {
  createdAt: true,
  openedAt: true,
  readyAt: true,
  closedAt: true,
} as const;

interface Repair {
  set: Record<string, unknown>;
  unset?: typeof strayDatesUnset;
  kinds: ("closings" | "creators" | "flowDates" | "missedClosings")[];
}

/** Only what is missing: what the webhooks stored is never replaced. */
const toRepair = (stored: StoredPr, pullRequest: ListedPullRequest): Repair => {
  const repair: Repair = { set: {}, kinds: [] };
  const closedAt = pullRequest.closed_at
    ? new Date(pullRequest.closed_at)
    : undefined;

  if (!stored.creator?.type && pullRequest.user) {
    repair.set.creator = toBasicUser(pullRequest.user);
    repair.kinds.push("creators");
  }

  if (!stored.flowDates?.createdAt) {
    const createdAt = new Date(pullRequest.created_at);
    Object.assign(
      repair.set,
      toFlowDatesSet({
        createdAt,
        openedAt: createdAt,
        ...(pullRequest.draft ? {} : { readyAt: createdAt }),
        ...(closedAt ? { closedAt } : {}),
      }),
    );
    repair.unset = strayDatesUnset;
    repair.kinds.push("flowDates");
  }

  // open again on github: `edited` brings the document back in line
  if (!closedAt) return repair;

  const lacksClosedAt =
    stored.flowDates?.createdAt && !stored.flowDates.closedAt;
  if (lacksClosedAt) Object.assign(repair.set, toClosedAtSet(closedAt));
  if (!stored.isClosed || typeof stored.isMerged !== "boolean") {
    repair.set.isClosed = true;
    repair.set.isMerged = !!pullRequest.merged_at;
  }
  if (!stored.isClosed) repair.kinds.push("missedClosings");
  else if (lacksClosedAt || typeof stored.isMerged !== "boolean") {
    repair.kinds.push("closings");
  }
  return repair;
};

type PrFactsRun = RepositoryRun<RestOctokit, BackfillPrFactsReport>;

const writeRepairs = async (
  run: PrFactsRun,
  repairs: { stored: StoredPr; repair: Repair }[],
): Promise<void> => {
  for (const { stored, repair } of repairs) {
    if (repair.kinds.length === 0) continue;
    const isWritten = await writeRepair(run, stored, {
      $set: repair.set,
      ...(repair.unset ? { $unset: repair.unset } : {}),
    });
    if (!isWritten) continue;
    for (const kind of repair.kinds) run.report[kind]++;
  }
};

/** newest first, 100 a request, down to the oldest pull request to repair */
const repairFromGithub = async (
  run: PrFactsRun,
  candidates: StoredPr[],
): Promise<void> => {
  const { octokit, repository, report } = run;
  const [owner, repo] = repository.fullName.split("/") as [string, string];
  const pending = new Map(
    candidates.map((stored) => [stored.pr.number, stored]),
  );

  for (let page = 1; pending.size > 0; page++) {
    const { data, headers } = await octokit.rest.pulls.list({
      owner,
      repo,
      state: "all",
      sort: "created",
      direction: "desc",
      per_page: pageSize,
      page,
    });
    // the name may belong to another repository since
    if (data.some(({ base }) => Number(base.repo.id) !== repository._id)) {
      throw new Error("this name is now another repository");
    }

    const found = data.flatMap((pullRequest) => {
      const stored = pending.get(pullRequest.number);
      pending.delete(pullRequest.number);
      return stored ? [{ stored, repair: toRepair(stored, pullRequest) }] : [];
    });
    await writeRepairs(run, found);

    const oldestListed = data.at(-1)?.number;
    if (data.length < pageSize || oldestListed === undefined) break;
    if (Math.min(...pending.keys()) > oldestListed) break;
    const rateLimit = {
      remaining: Number(headers["x-ratelimit-remaining"]),
      limit: Number(headers["x-ratelimit-limit"]),
    };
    if (isUnderReserve(rateLimit)) throw new RateLimitReserveError();
  }

  report.skipped += pending.size;
};

/**
 * Reads again from github what `prs` documents lack: the author, not stored
 * before 2026-09-11, the flow dates with their stats weeks, whether a closed
 * pull request was merged, and the closing of those left open here.
 *
 * Running it again resumes where it stopped.
 */
export const backfillPrFacts = (
  options: BackfillPrFactsOptions,
): Promise<BackfillPrFactsReport[]> => {
  const now = new Date();
  return backfillRepositories({
    ...options,
    findCandidates: (prs, repository) =>
      prs
        .find(buildCandidatesCriteria(repository._id, now))
        .project<StoredPr>({
          creator: 1,
          flowDates: 1,
          isClosed: 1,
          isMerged: 1,
          pr: 1,
          updated: 1,
        })
        .toArray(),
    createReport: (report) => ({
      ...report,
      creators: 0,
      flowDates: 0,
      closings: 0,
      missedClosings: 0,
    }),
    repair: repairFromGithub,
  });
};
