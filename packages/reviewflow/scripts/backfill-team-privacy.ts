/**
 * Fills the privacy of the teams stored before reviewflow wrote it, read from
 * GitHub: until then, the webapp shows them as secret ones, to their members
 * and the owners only.
 *
 * Usage (run from packages/reviewflow, `@reviewflow/core` built):
 *   node scripts/backfill-team-privacy.ts [--write]
 *
 * Default is a dry run: it reads GitHub too, and only counts what it would
 * write. One GitHub request per 100 teams of an org, and one per org.
 *
 * Loads the configuration of the server, as it does (`.env.schema`). No index
 * is created and the retention does not run, so the server can stay up. Running
 * it again resumes where it stopped.
 */

import "varlock/auto-load";
import { backfillTeamPrivacy } from "../src/backfills/backfillTeamPrivacy.ts";
import { runGithubBackfill } from "./runGithubBackfill.ts";

await runGithubBackfill({
  scriptName: "backfill-team-privacy.ts",
  subjects: "orgs",
  backfill: backfillTeamPrivacy,
});
