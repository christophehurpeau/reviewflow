import { isOrgInstallationActive } from "@reviewflow/core";
import type { Org, OrgTeam } from "@reviewflow/core";
import { readInstallationAccount } from "../context/readInstallationAccount.ts";
import type { OctokitPaginate, OctokitRestCompat } from "../octokit.ts";
import type {
  BackfillOptions,
  RepositoryReport,
} from "./backfillRepositories.ts";

export interface TeamPrivacyReport extends RepositoryReport {
  updated: number;
}

interface TeamsOctokit {
  rest: OctokitRestCompat;
  paginate: OctokitPaginate;
}

interface FillOrgOptions {
  teamIds: OrgTeam["_id"][];
  setPrivacy: (teamId: OrgTeam["_id"], privacy: string) => Promise<unknown>;
  octokit: TeamsOctokit;
  org: Org;
  dryRun: boolean;
  report: TeamPrivacyReport;
}

const withoutPrivacy = { privacy: { $exists: false } };

const fillOrg = async ({
  teamIds,
  setPrivacy,
  octokit,
  org,
  dryRun,
  report,
}: FillOrgOptions): Promise<void> => {
  // the login may have been renamed since it was stored
  const { login } = await readInstallationAccount(
    octokit,
    org.installationId!,
    org._id,
  );
  const listed = await octokit.paginate(octokit.rest.teams.list, {
    org: login,
    per_page: 100,
  });
  const privacyOf = new Map(listed.map(({ id, privacy }) => [id, privacy]));

  for (const teamId of teamIds) {
    const privacy = privacyOf.get(teamId);
    if (privacy === undefined) {
      report.skipped++;
      continue;
    }
    if (!dryRun) await setPrivacy(teamId, privacy);
    report.updated++;
  }
};

/**
 * Fills the privacy of the teams stored before the bot wrote it: until then,
 * the webapp shows them as secret ones. Nothing else of a team is written, so
 * it can run beside the bot, whose syncs are serialized in its own process
 * only. A team already filled is left alone, and one github no longer lists is
 * skipped: the next sync of the org deletes it.
 */
export const backfillTeamPrivacy = async <Octokit extends TeamsOctokit>({
  mongoStores,
  auth,
  dryRun,
  onReport,
}: BackfillOptions<Octokit, TeamPrivacyReport>): Promise<
  TeamPrivacyReport[]
> => {
  const client = await mongoStores.connection.getConnection();
  const db = client.db();
  const teams = db.collection<OrgTeam>("orgTeams");
  const orgIds = await teams.distinct("org.id", withoutPrivacy);
  const orgs = await db
    .collection<Org>("orgs")
    .find({ _id: { $in: orgIds } })
    .sort({ login: 1 })
    .toArray();

  const reports: TeamPrivacyReport[] = [];
  for (const org of orgs) {
    const candidates = await teams
      .find({ "org.id": org._id, ...withoutPrivacy })
      .toArray();
    const report: TeamPrivacyReport = {
      fullName: org.login,
      candidates: candidates.length,
      updated: 0,
      skipped: 0,
    };
    try {
      if (!org.installationId || !isOrgInstallationActive(org)) {
        throw new Error("no active installation");
      }
      const octokit = await auth(org.installationId);
      await fillOrg({
        teamIds: candidates.map(({ _id }) => _id),
        setPrivacy: (_id, privacy) =>
          teams.updateOne({ _id, ...withoutPrivacy }, { $set: { privacy } }),
        octokit,
        org,
        dryRun,
        report,
      });
    } catch (error) {
      report.error = error instanceof Error ? error.message : String(error);
    }
    onReport?.(report);
    reports.push(report);
  }
  return reports;
};
