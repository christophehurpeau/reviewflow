import { getRawPrsCollection } from "@reviewflow/core";
import type {
  MongoStores,
  Org,
  RawPrsCollection,
  Repository,
  ReviewflowPr,
  User,
} from "@reviewflow/core";

/** the share of the installation's hourly rate limit left to the live events */
const rateLimitReserveRatio = 0.5;

export interface RateLimitState {
  remaining: number;
  limit: number;
}

/** a count github did not give is NaN, which compares false */
export const isUnderReserve = ({ remaining, limit }: RateLimitState): boolean =>
  remaining < limit * rateLimitReserveRatio;

export class RateLimitReserveError extends Error {
  override name = "RateLimitReserveError";

  constructor() {
    super("rate limit reserve reached, run again in an hour");
  }
}

export interface RepositoryReport {
  fullName: string;
  /** documents to look at on github */
  candidates: number;
  /** not found on github, or written by the bot meanwhile */
  skipped: number;
  /** what stopped this repository before its end: run again to resume */
  error?: string;
}

export interface RepositoryRun<Octokit, Report extends RepositoryReport> {
  prs: RawPrsCollection;
  octokit: Octokit;
  repository: Repository;
  dryRun: boolean;
  report: Report;
}

export interface BackfillOptions<Octokit, Report extends RepositoryReport> {
  mongoStores: Pick<MongoStores, "connection">;
  auth: (installationId: number) => Promise<Octokit>;
  dryRun: boolean;
  /** called after each repository */
  onReport?: (report: Report) => void;
}

interface BackfillRepositoriesOptions<
  Octokit,
  Stored,
  Report extends RepositoryReport,
> extends BackfillOptions<Octokit, Report> {
  findCandidates: (
    prs: RawPrsCollection,
    repository: Repository,
  ) => Promise<Stored[]>;
  createReport: (report: RepositoryReport) => Report;
  /** writes with `writeRepair`, throws `RateLimitReserveError` to leave the rest for later */
  repair: (
    run: RepositoryRun<Octokit, Report>,
    candidates: Stored[],
  ) => Promise<void>;
}

interface PrUpdate {
  $set: Record<string, unknown>;
  $unset?: Record<string, true>;
}

/**
 * On the raw collection: `updated` keeps dating the documents' own activity,
 * which the retention reads, and nothing is relayed to the webapp server.
 * False, and counted as skipped, when the bot wrote the document since it was
 * read. A dry run writes nothing and answers true.
 */
export const writeRepair = async (
  {
    prs,
    dryRun,
    report,
  }: Pick<
    RepositoryRun<unknown, RepositoryReport>,
    "dryRun" | "prs" | "report"
  >,
  stored: Pick<ReviewflowPr, "_id" | "updated">,
  update: PrUpdate,
): Promise<boolean> => {
  if (dryRun) return true;
  const { matchedCount } = await prs.updateOne(
    { _id: stored._id, updated: stored.updated },
    update,
  );
  if (matchedCount > 0) return true;
  report.skipped++;
  return false;
};

/**
 * Repairs the pull requests of every repository from github, one repository
 * after the other. A repository that fails does not stop the next ones, and an
 * installation at its rate limit reserve is not asked anything more.
 */
export const backfillRepositories = async <
  Octokit,
  Stored,
  Report extends RepositoryReport,
>({
  mongoStores,
  auth,
  dryRun,
  onReport,
  findCandidates,
  createReport,
  repair,
}: BackfillRepositoriesOptions<Octokit, Stored, Report>): Promise<Report[]> => {
  const prs = await getRawPrsCollection(mongoStores);
  const client = await mongoStores.connection.getConnection();
  const db = client.db();
  const reports: Report[] = [];
  const installationsUnderReserve = new Set<number>();

  const repositories = await db
    .collection<Repository>("repositories")
    .find()
    .sort({ fullName: 1 })
    .toArray();

  for (const repository of repositories) {
    const candidates = await findCandidates(prs, repository);
    if (candidates.length === 0) continue;

    const report = createReport({
      fullName: repository.fullName,
      candidates: candidates.length,
      skipped: 0,
    });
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
      await repair({ prs, octokit, repository, dryRun, report }, candidates);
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
