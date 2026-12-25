/**
 * Fills what the stored pull requests lack, read again from GitHub: their
 * author (not stored before 2026-09-11), their dates, whether they were
 * merged, and the closing of those left open.
 *
 * Usage (run from packages/reviewflow, `@reviewflow/core` built):
 *   node scripts/backfill-pr-facts.ts [--write]
 *
 * Default is a dry run: it reads GitHub too, and only counts what it would
 * write. About one GitHub request per 100 pull requests of a repository; it
 * leaves half of each installation's hourly rate limit to the bot.
 *
 * Loads the configuration of the server, as it does (`.env.schema`). No index
 * is created and the retention does not run, so the server can stay up. Running
 * it again resumes where it stopped.
 */

/* oxlint-disable no-console -- this is a cli script, its output is the point */

import "varlock/auto-load";
import { argv, env, exit } from "node:process";
import { createMongoConnection } from "@reviewflow/core";
import { createProbot } from "probot";
import { backfillPrFacts } from "../src/backfills/backfillPrFacts.ts";

const args = argv.slice(2);
const unknownArg = args.find((arg) => arg !== "--write");
if (unknownArg) {
  console.error(`Unknown argument: ${unknownArg}`);
  console.error("Usage: node scripts/backfill-pr-facts.ts [--write]");
  exit(1);
}

const dryRun = !args.includes("--write");

const probot = createProbot({ env: { ...env, LOG_LEVEL: "error" } });
await probot.ready();
const connection = createMongoConnection();

try {
  const reports = await backfillPrFacts({
    mongoStores: { connection },
    auth: (installationId) => probot.auth(installationId),
    dryRun,
    onReport: ({ fullName, error, ...counts }) => {
      const shown = Object.entries(counts)
        .filter(([, count]) => count > 0)
        .map(([name, count]) => `${name} ${count}`)
        .join(", ");
      console.log(
        `${fullName}: ${shown}${error ? ` | STOPPED: ${error}` : ""}`,
      );
    },
  });

  const stopped = reports.filter(({ error }) => error !== undefined).length;
  console.log(
    `${reports.length} repositories read, ${stopped} stopped before their end.`,
  );
  if (dryRun) console.log("Dry run: nothing written. Pass --write to write.");
  if (stopped > 0) process.exitCode = 1;
} finally {
  await connection.close();
}
