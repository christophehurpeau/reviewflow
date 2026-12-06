import { randomUUID } from "node:crypto";
import { inject } from "vitest";
import { MongoConnection } from "liwi-mongo";
import { createMemoryMongoClient } from "liwi-mongo/memory";
import init from "../mongo.ts";
import type { MongoStores } from "../mongo.ts";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

// the `mongodb` version liwi-mongo ships, not necessarily the root one
type Db = ReturnType<
  Awaited<ReturnType<MongoConnection["getConnection"]>>["db"]
>;

export interface TestMongoStores extends MongoStores {
  /** raw database: the subscribe stores do not expose their collection */
  db: Db;
  /** drops the database and closes the connection */
  dispose: () => Promise<void>;
}

/** `REVIEWFLOW_TEST_MONGO=memory`: liwi-mongo's in-memory client instead of a real mongod. */
export const isMemoryMongo = process.env.REVIEWFLOW_TEST_MONGO === "memory";

function createConnection(database: string): MongoConnection {
  if (isMemoryMongo) {
    return new MongoConnection({
      client: createMemoryMongoClient({ database }).client,
    });
  }

  const url = new URL(inject("mongoUri"));
  return new MongoConnection({
    host: url.hostname,
    port: url.port,
    database,
  });
}

/**
 * Real stores over the mongod started by `scripts/vitestMongoGlobalSetup.ts`,
 * on a database of their own, or over liwi-mongo's in-memory client when
 * `isMemoryMongo`. Call `dispose` in `afterAll`.
 */
export async function createTestMongoStores(): Promise<TestMongoStores> {
  const database = `test_${randomUUID().replaceAll("-", "")}`;

  const stores = init(createConnection(database));
  await stores.ready;
  const client = await stores.connection.getConnection();
  const db = client.db(database);

  return {
    ...stores,
    db,
    dispose: async () => {
      await db.dropDatabase();
      await stores.connection.close();
    },
  };
}
