/** What the scripts repairing the stored pull requests from github share. */

/* oxlint-disable no-console -- used by cli scripts, their output is the point */

import "varlock/auto-load";
import { argv, env, exit } from "node:process";
import { createMongoConnection, exitWithoutMongo } from "@reviewflow/core";
import type { ProbotOctokit } from "probot";
import { createProbot } from "probot";
import type {
  BackfillOptions,
  RepositoryReport,
} from "../src/backfills/backfillRepositories.ts";

interface RunGithubBackfillOptions<Report extends RepositoryReport> {
  /** the file run, for its usage line */
  scriptName: string;
  /** what a report is about, `repositories` unless set */
  subjects?: string;
  backfill: (
    options: BackfillOptions<InstanceType<typeof ProbotOctokit>, Report>,
  ) => Promise<Report[]>;
}

const formatReport = ({
  fullName,
  error,
  ...counts
}: RepositoryReport): string => {
  const shown = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} ${count}`)
    .join(", ");
  return `${fullName}: ${shown}${error ? ` | STOPPED: ${error}` : ""}`;
};

/** A dry run unless `--write` is passed. Exits with 1 when one of its subjects stopped before its end. */
export const runGithubBackfill = async <Report extends RepositoryReport>({
  scriptName,
  subjects = "repositories",
  backfill,
}: RunGithubBackfillOptions<Report>): Promise<void> => {
  const args = argv.slice(2);
  const unknownArg = args.find((arg) => arg !== "--write");
  if (unknownArg) {
    console.error(`Unknown argument: ${unknownArg}`);
    console.error(`Usage: node scripts/${scriptName} [--write]`);
    exit(1);
  }

  const dryRun = !args.includes("--write");

  const probot = createProbot({ env: { ...env, LOG_LEVEL: "error" } });
  await probot.ready();
  const connection = createMongoConnection();
  await exitWithoutMongo({ connection });

  try {
    const reports = await backfill({
      mongoStores: { connection },
      auth: (installationId) => probot.auth(installationId),
      dryRun,
      onReport: (report) => {
        console.log(formatReport(report));
      },
    });

    const stopped = reports.filter(({ error }) => error !== undefined).length;
    console.log(
      `${reports.length} ${subjects} read, ${stopped} stopped before their end.`,
    );
    if (dryRun) console.log("Dry run: nothing written. Pass --write to write.");
    if (stopped > 0) process.exitCode = 1;
  } finally {
    await connection.close();
  }
};
