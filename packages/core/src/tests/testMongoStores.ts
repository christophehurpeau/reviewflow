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

export interface CreateTestMongoStoresOptions {
  /**
   * true for a test the in-memory client cannot answer: a query plan, the
   * cleanups `init` runs at startup, a method it does not have
   */
  mongod?: boolean;
}

/**
 * Real stores, on a database of their own. Call `dispose` in `afterAll`.
 *
 * The data is kept in the test's process by `liwi-mongo/memory`: on mongod,
 * creating the collections and their indexes alone takes half a second a file,
 * one database at a time. `mongod: true` takes the one started by
 * `scripts/vitestMongoGlobalSetup.ts`, and `TEST_MONGO=mongod` takes it for
 * every test, to check that they pass on both.
 */
export async function createTestMongoStores({
  mongod = false,
}: CreateTestMongoStoresOptions = {}): Promise<TestMongoStores> {
  if (!mongod && process.env.TEST_MONGO !== "mongod") {
    const { client } = createMemoryMongoClient();
    const memoryStores = init(new MongoConnection({ client }));
    await memoryStores.ready;
    return {
      ...memoryStores,
      db: client.db(),
      dispose: () => memoryStores.connection.close(),
    };
  }

  const url = new URL(inject("mongoUri"));
  const database = `test_${randomUUID().replaceAll("-", "")}`;

  // `init` reads its connection settings from the environment
  process.env.MONGO_HOST = url.hostname;
  process.env.MONGO_PORT = url.port;
  process.env.MONGO_DB = database;
  delete process.env.MONGO_USER;
  delete process.env.MONGO_PASSWORD;

  const stores = init();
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
