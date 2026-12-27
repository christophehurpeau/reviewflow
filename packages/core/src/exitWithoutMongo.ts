import { flush } from "@sentry/node";
import type { MongoStores } from "./mongo.ts";

const flushTimeoutMs = 2000;

/**
 * Await before starting anything: ends the process when mongo cannot be
 * reached, for it to be restarted. The indexes are only created, and the old
 * documents dropped, at startup.
 *
 * An explicit exit: a rejected top-level `await` is only logged once something
 * listens to `uncaughtException`, and the process then ends with 0, or stays up
 * without listening.
 */
export const exitWithoutMongo = async ({
  connection,
}: Pick<MongoStores, "connection">): Promise<void> => {
  try {
    await connection.getConnection();
  } catch (error: unknown) {
    // liwi logs it too, but the scripts configure no log handler
    // oxlint-disable-next-line no-console
    console.error("Could not connect to mongo", error);
    await flush(flushTimeoutMs);
    // oxlint-disable-next-line unicorn/no-process-exit
    process.exit(1);
  }
};
