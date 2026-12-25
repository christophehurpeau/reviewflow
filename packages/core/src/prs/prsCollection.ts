import type { MongoStore } from "liwi-mongo";
import type { MongoStores, ReviewflowPr } from "../mongo.ts";

// the `mongodb` version liwi-mongo ships, not necessarily the root one
export type RawPrsCollection = Awaited<MongoStore<ReviewflowPr>["collection"]>;

/**
 * The `prs` collection itself, for what its subscribe store has no method for:
 * an aggregation, an update with a pipeline. A write made here is not relayed
 * to the webapp server and leaves `updated` alone.
 */
export const getRawPrsCollection = async (
  mongoStores: Pick<MongoStores, "connection">,
): Promise<RawPrsCollection> => {
  const client = await mongoStores.connection.getConnection();
  return client.db().collection<ReviewflowPr>("prs");
};
