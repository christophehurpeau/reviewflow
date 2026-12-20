import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import { migratePrDefaultOptions } from "./prDefaultOptionsMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const changedBy = {
  id: 10,
  login: "owner",
  at: new Date(0),
  via: "migration" as const,
};

const withoutPrDefaultOptions = (): AccountOptions => {
  const { prDefaultOptions: _prDefaultOptions, ...options } =
    defaultAccountOptions;
  return options as AccountOptions;
};

const migrated = {
  autoMerge: false,
  autoMergeWithSkipCi: false,
  deleteAfterMerge: true,
};

describe("migratePrDefaultOptions", () => {
  let stores: TestMongoStores;

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  beforeEach(async () => {
    await stores.accountOptions.deleteMany({});
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("fills the options and the options pending a commit", async () => {
    await stores.accountOptions.insertOne({
      _id: 1,
      accountType: "Organization",
      options: withoutPrDefaultOptions(),
      changedBy,
      repositorySync: {
        repository: { id: 2, name: "settings" },
        blobSha: "blob",
        commitSha: "commit",
        pending: {
          blobSha: "next",
          options: withoutPrDefaultOptions(),
          changedBy,
        },
      },
    });

    await migratePrDefaultOptions(stores);

    const document = await stores.accountOptions.findByKey(1);
    expect(document?.options.prDefaultOptions).toEqual(migrated);
    expect(document?.repositorySync?.pending?.options.prDefaultOptions).toEqual(
      migrated,
    );
  });

  it("keeps the ones stored", async () => {
    const stored = { ...migrated, autoMerge: true };
    await stores.accountOptions.insertOne({
      _id: 1,
      accountType: "Organization",
      options: { ...defaultAccountOptions, prDefaultOptions: stored },
      changedBy,
    });

    await migratePrDefaultOptions(stores);

    const document = await stores.accountOptions.findByKey(1);
    expect(document?.options.prDefaultOptions).toEqual(stored);
  });
});
