/**
 * Writes the notifications of the reviews already requested when the bot
 * started to write them: until then, the webapp only lists a pending review
 * once its pull request receives an event. Also fills the `reviewProgress` and
 * `canDecline` of the notifications written before them, which decide the
 * actions the webapp offers.
 *
 * Usage (run from packages/reviewflow, `@reviewflow/core` built):
 *   node scripts/backfill-review-request-notifications.ts [--write]
 *
 * Default is a dry run: it only counts the pull requests waiting for a review.
 *
 * Loads the configuration of the server, as it does (`.env.schema`), for its
 * `MONGO_*` variables. It only opens a connection: no index is created and the
 * retention does not run. Nothing is sent on slack. A notification written by
 * the running bot at the same moment makes it fail: run it again.
 */

/* oxlint-disable no-console -- this is a cli script, its output is the point */

import "varlock/auto-load";
import { argv, exit } from "node:process";
import {
  createMongoConnection,
  createNotificationsStore,
  exitWithoutMongo,
} from "@reviewflow/core";
import { backfillReviewRequestNotifications } from "../src/backfills/backfillReviewRequestNotifications.ts";

const args = argv.slice(2);
const unknownArg = args.find((arg) => arg !== "--write");
if (unknownArg) {
  console.error(`Unknown argument: ${unknownArg}`);
  console.error(
    "Usage: node scripts/backfill-review-request-notifications.ts [--write]",
  );
  exit(1);
}

const dryRun = !args.includes("--write");

const connection = createMongoConnection();
await exitWithoutMongo({ connection });

try {
  const { pullRequests, notifications } =
    await backfillReviewRequestNotifications({
      mongoStores: {
        connection,
        notifications: createNotificationsStore(connection),
      },
      dryRun,
    });

  console.log(
    dryRun
      ? `Dry run: ${pullRequests} pull requests waiting for a review. Pass --write to write their notifications.`
      : `${notifications} notifications written, for ${pullRequests} pull requests waiting for a review.`,
  );
} finally {
  await connection.close();
}
