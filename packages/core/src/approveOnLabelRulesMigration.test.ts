import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AccountOptions, ApproveOnLabel } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import { migrateApproveOnLabelRules } from "./approveOnLabelRulesMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const rule: ApproveOnLabel = {
  labelNames: ["risk: low"],
  repositories: [{ id: 1, name: "repo" }],
  commitAuthorsTeams: [{ id: 2, name: "devs" }],
};

const changedBy = {
  id: 10,
  login: "owner",
  at: new Date(0),
  via: "webapp" as const,
};

const withSingleRule = (): AccountOptions =>
  ({
    ...defaultAccountOptions,
    approveOnLabel: rule,
  }) as unknown as AccountOptions;

describe("migrateApproveOnLabelRules", () => {
  let stores: TestMongoStores;

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("turns a single stored rule into a list of one, pending options included", async () => {
    await stores.accountOptions.insertOne({
      _id: 1,
      accountType: "Organization",
      options: withSingleRule(),
      changedBy,
      repositorySync: {
        repository: { id: 3, name: "settings" },
        blobSha: "blob",
        commitSha: "commit",
        pending: { blobSha: "next", options: withSingleRule(), changedBy },
      },
    });
    await stores.accountOptions.insertOne({
      _id: 2,
      accountType: "Organization",
      options: { ...defaultAccountOptions, approveOnLabel: [rule, rule] },
      changedBy,
    });
    const alreadyMigrated = await stores.accountOptions.findByKey(2);

    await migrateApproveOnLabelRules(stores);

    const migrated = await stores.accountOptions.findByKey(1);
    expect(migrated?.options.approveOnLabel).toEqual([rule]);
    expect(migrated?.repositorySync?.pending?.options.approveOnLabel).toEqual([
      rule,
    ]);
    expect(await stores.accountOptions.findByKey(2)).toEqual(alreadyMigrated);
  });
});
