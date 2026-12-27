/**
 * Fills the stats weeks of the pull requests (`statsOpenedWeek`,
 * `statsEndedWeek`) from their flow dates and repairs any that drifted.
 *
 * Usage (run from packages/reviewflow, `@reviewflow/core` built):
 *   node scripts/backfill-pr-stats-weeks.ts [--write]
 *
 * Default is a dry run: it only counts the documents it would update.
 *
 * Loads the configuration of the server, as it does (`.env.schema`), for its
 * `MONGO_*` variables. It only opens a connection: no index is created and the
 * retention does not run, so the server can stay up. Needs mongod 5.0 or later
 * (`$dateTrunc`). Running it again matches nothing.
 */

/* oxlint-disable no-console -- this is a cli script, its output is the point */

import "varlock/auto-load";
import { argv, exit } from "node:process";
import { createMongoConnection, exitWithoutMongo } from "@reviewflow/core";
import { backfillPrStatsWeeks } from "../src/backfills/backfillPrStatsWeeks.ts";

const args = argv.slice(2);
const unknownArg = args.find((arg) => arg !== "--write");
if (unknownArg) {
  console.error(`Unknown argument: ${unknownArg}`);
  console.error("Usage: node scripts/backfill-pr-stats-weeks.ts [--write]");
  exit(1);
}

const dryRun = !args.includes("--write");

const connection = createMongoConnection();
await exitWithoutMongo({ connection });

try {
  const { outdated, updated } = await backfillPrStatsWeeks({
    mongoStores: { connection },
    dryRun,
  });

  console.log(
    dryRun
      ? `Dry run: ${outdated} pull requests to update. Pass --write to update them.`
      : `${updated} pull requests updated, out of ${outdated} outdated.`,
  );
} finally {
  await connection.close();
}
