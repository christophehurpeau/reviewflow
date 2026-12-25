import {
  getRawPrsCollection,
  toClosedAtSet,
  toFlowDatesSet,
} from "@reviewflow/core";
import type {
  MongoStores,
  Org,
  RawPrsCollection,
  Repository,
  ReviewflowPr,
  User,
} from "@reviewflow/core";
import { toBasicUser } from "../events/pr-handlers/utils/PullRequestData.ts";
import type { OctokitRestCompat, RestEndpointMethodTypes } from "../octokit";

const pageSize = 100;
/** the share of the installation's hourly rate limit left to the live events */
const rateLimitReserveRatio = 0.5;
/** open for that long without any event: its closing may have been missed */
const inactiveOpenDays = 30;
const dayMs = 24 * 60 * 60 * 1000;

type ListedPullRequest =
  RestEndpointMethodTypes["pulls"]["list"]["response"]["data"][number];

type StoredPr = Pick<
  ReviewflowPr,
  "_id" | "creator" | "flowDates" | "isClosed" | "isMerged" | "pr" | "updated"
>;

export interface BackfillPrFactsOptions {
  mongoStores: Pick<MongoStores, "connection">;
  auth: (installationId: number) => Promise<{ rest: OctokitRestCompat }>;
  dryRun: boolean;
  /** called after each repository */
  onReport?: (report: BackfillPrFactsReport) => void;
}

export interface BackfillPrFactsReport {
  fullName: string;
  /** documents to look at on github */
  candidates: number;
  /** what was written, or would be in a dry run; one document can count in several */
  creators: number;
  flowDates: number;
  /** a closing date, or whether it was merged, unknown until now */
  closings: number;
  /** documents still open here, closed on github */
  missedClosings: number;
  /** not listed by github, or written by the bot meanwhile */
  skipped: number;
  /** what stopped this repository before its end: run again to resume */
  error?: string;
}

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

const isUnderReserve = (
  headers: Record<string, number | string | undefined>,
): boolean => {
  const remaining = Number(headers["x-ratelimit-remaining"]);
  const limit = Number(headers["x-ratelimit-limit"]);
  // a header absent is NaN, which compares false
  return remaining < limit * rateLimitReserveRatio;
};

class RateLimitReserveError extends Error {
  override name = "RateLimitReserveError";

  constructor() {
    super("rate limit reserve reached, run again in an hour");
  }
}

interface RepositoryRun {
  prs: RawPrsCollection;
  octokit: { rest: OctokitRestCompat };
  repository: Repository;
  dryRun: boolean;
  report: BackfillPrFactsReport;
}

const writeRepairs = async (
  { prs, dryRun, report }: RepositoryRun,
  repairs: { stored: StoredPr; repair: Repair }[],
): Promise<void> => {
  for (const { stored, repair } of repairs) {
    if (repair.kinds.length === 0) continue;
    if (!dryRun) {
      // `updated` unchanged since it was read: the bot did not write meanwhile
      const { matchedCount } = await prs.updateOne(
        { _id: stored._id, updated: stored.updated },
        {
          $set: repair.set,
          ...(repair.unset ? { $unset: repair.unset } : {}),
        },
      );
      if (matchedCount === 0) {
        report.skipped++;
        continue;
      }
    }
    for (const kind of repair.kinds) report[kind]++;
  }
};

/** newest first, 100 a request, down to the oldest pull request to repair */
const repairFromGithub = async (
  run: RepositoryRun,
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
    if (isUnderReserve(headers)) throw new RateLimitReserveError();
  }

  report.skipped += pending.size;
};

/**
 * Reads again from github what `prs` documents lack: the author, not stored
 * before 2026-09-11, the flow dates with their stats weeks, whether a closed
 * pull request was merged, and the closing of those left open here.
 *
 * Writes on the raw collection: `updated` keeps dating the documents' own
 * activity, which the retention reads, and nothing is relayed to the webapp
 * server. Running it again resumes where it stopped.
 */
export const backfillPrFacts = async ({
  mongoStores,
  auth,
  dryRun,
  onReport,
}: BackfillPrFactsOptions): Promise<BackfillPrFactsReport[]> => {
  const prs = await getRawPrsCollection(mongoStores);
  const client = await mongoStores.connection.getConnection();
  const db = client.db();
  const now = new Date();
  const reports: BackfillPrFactsReport[] = [];
  const installationsUnderReserve = new Set<number>();

  const repositories = await db
    .collection<Repository>("repositories")
    .find()
    .sort({ fullName: 1 })
    .toArray();

  for (const repository of repositories) {
    const candidates = await prs
      .find(buildCandidatesCriteria(repository._id, now))
      .project<StoredPr>({
        creator: 1,
        flowDates: 1,
        isClosed: 1,
        isMerged: 1,
        pr: 1,
        updated: 1,
      })
      .toArray();
    if (candidates.length === 0) continue;

    const report: BackfillPrFactsReport = {
      fullName: repository.fullName,
      candidates: candidates.length,
      creators: 0,
      flowDates: 0,
      closings: 0,
      missedClosings: 0,
      skipped: 0,
    };
    const { id: accountId, type } = repository.account;
    const account = await db
      .collection<Org | User>(type === "Organization" ? "orgs" : "users")
      .findOne({ _id: accountId });
    const installationId = account?.installationId;

    try {
      if (!installationId) throw new Error("no installation");
      if (installationsUnderReserve.has(installationId)) {
        throw new RateLimitReserveError();
      }
      const octokit = await auth(installationId);
      await repairFromGithub(
        { prs, octokit, repository, dryRun, report },
        candidates,
      );
    } catch (error) {
      if (error instanceof RateLimitReserveError && installationId) {
        installationsUnderReserve.add(installationId);
      }
      report.error = error instanceof Error ? error.message : String(error);
    }

    onReport?.(report);
    reports.push(report);
  }

  return reports;
};
