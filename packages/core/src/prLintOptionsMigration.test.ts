import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import { migratePrLintOptions } from "./prLintOptionsMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const elaxEnergieId = 82_395_650;
const ornikarId = 14_105_587;

const beforeMigration = (
  overrides: Partial<AccountOptions> = {},
): AccountOptions => {
  const {
    requireDescription: _requireDescription,
    suggestBranchName: _suggestBranchName,
    ...options
  } = defaultAccountOptions;
  const stored = { ...options, ...overrides };
  return stored as AccountOptions;
};

const changedByVia = (via: "migration" | "webapp") => ({
  id: 1,
  login: "owner",
  at: new Date(0),
  via,
});

describe("migratePrLintOptions", () => {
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

  it("gives ornikar its rules and the title lint it enforced", async () => {
    await stores.accountOptions.insertOne({
      _id: ornikarId,
      accountType: "Organization",
      options: beforeMigration({
        lintPullRequestTitleWithConventionalCommit: false,
      }),
      changedBy: changedByVia("migration"),
    });

    await migratePrLintOptions(stores);

    const document = await stores.accountOptions.findByKey(ornikarId);
    expect(document?.options).toMatchObject({
      lintPullRequestTitleWithConventionalCommit: true,
      requireDescription: true,
      suggestBranchName: true,
      titleTicket: { statusName: "jira-issue" },
      allowedBaseBranches: { patterns: expect.arrayContaining(["main-*"]) },
    });
  });

  it("keeps the title lint an owner turned off since", async () => {
    await stores.accountOptions.insertOne({
      _id: ornikarId,
      accountType: "Organization",
      options: beforeMigration({
        lintPullRequestTitleWithConventionalCommit: false,
      }),
      changedBy: changedByVia("webapp"),
    });

    await migratePrLintOptions(stores);

    const document = await stores.accountOptions.findByKey(ornikarId);
    expect(document?.options.lintPullRequestTitleWithConventionalCommit).toBe(
      false,
    );
  });

  it("gives Elax its ticket rule and the others the defaults, once", async () => {
    await stores.accountOptions.insertOne({
      _id: elaxEnergieId,
      accountType: "Organization",
      options: beforeMigration(),
      changedBy: changedByVia("migration"),
    });
    await stores.accountOptions.insertOne({
      _id: 1,
      accountType: "Organization",
      options: beforeMigration(),
      changedBy: changedByVia("migration"),
    });

    await migratePrLintOptions(stores);
    await stores.accountOptions.partialUpdateByKey(elaxEnergieId, {
      $set: { "options.requireDescription": true },
    });
    await migratePrLintOptions(stores);

    const elax = await stores.accountOptions.findByKey(elaxEnergieId);
    const other = await stores.accountOptions.findByKey(1);
    expect(elax?.options.titleTicket?.statusName).toBe("notion-ticket");
    expect(elax?.options.requireDescription).toBe(true);
    expect(other?.options).toEqual(defaultAccountOptions);
  });
});
