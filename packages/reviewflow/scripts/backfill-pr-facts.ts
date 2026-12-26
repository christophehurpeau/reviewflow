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

import "varlock/auto-load";
import { backfillPrFacts } from "../src/backfills/backfillPrFacts.ts";
import { runGithubBackfill } from "./runGithubBackfill.ts";

await runGithubBackfill({
  scriptName: "backfill-pr-facts.ts",
  backfill: backfillPrFacts,
});
