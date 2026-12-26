/**
 * Fills what the stats read of the reviews on the pull requests stored before
 * reviewflow wrote it, read again from GitHub: their first review, their
 * approval, who reviewed them and when first, how many times they were sent
 * back, and when a merged one was ready for review if it is unknown.
 *
 * Usage (run from packages/reviewflow, `@reviewflow/core` built):
 *   node scripts/backfill-pr-review-dates.ts [--write]
 *
 * Run `backfill-pr-facts.ts` first: a pull request without its opening date is
 * not looked at here.
 *
 * Default is a dry run: it reads GitHub too, and only counts what it would
 * write. About one GraphQL request per 50 pull requests reviewed; it leaves
 * half of each installation's hourly rate limit to the bot.
 *
 * Loads the configuration of the server, as it does (`.env.schema`). No index
 * is created and the retention does not run, so the server can stay up. Running
 * it again resumes where it stopped.
 */

import "varlock/auto-load";
import { backfillPrReviewDates } from "../src/backfills/backfillPrReviewDates.ts";
import { runGithubBackfill } from "./runGithubBackfill.ts";

await runGithubBackfill({
  scriptName: "backfill-pr-review-dates.ts",
  backfill: backfillPrReviewDates,
});
