import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AccountOptions } from "@reviewflow/modules";
import {
  defaultAccountOptions,
  matchesAnyNamePattern,
} from "@reviewflow/modules";
import { migrateCodeConfigOptions } from "./codeConfigOptionsMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const ornikarId = 14_105_587;
const reviewflowId = 64_312_233;

const changedBy = {
  id: 10,
  login: "owner",
  at: new Date(0),
  via: "migration" as const,
};

/** the options as stored before this migration */
const beforeMigration = (): AccountOptions => {
  const {
    ignoredRepositories: _ignoredRepositories,
    autoReviewers: _autoReviewers,
    disableAutoMerge: _disableAutoMerge,
    autoMergeRenovateWithSkipCi: _autoMergeRenovateWithSkipCi,
    disableBypassMergeFor: _disableBypassMergeFor,
    checksAllowedToFail: _checksAllowedToFail,
    onlyEnforceProgressWhenAutomergeEnabled:
      _onlyEnforceProgressWhenAutomergeEnabled,
    experimentalFeatures: _experimentalFeatures,
    botUsers: _botUsers,
    trustedApprovalApps: _trustedApprovalApps,
    defaultDmSettings: _defaultDmSettings,
    ...options
  } = defaultAccountOptions;
  return options as AccountOptions;
};

describe("migrateCodeConfigOptions", () => {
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

  const insert = (id: number, options: AccountOptions) =>
    stores.accountOptions.insertOne({
      _id: id,
      accountType: "Organization",
      options,
      changedBy,
    });

  it("gives ornikar patterns matching what its regular expressions matched", async () => {
    await insert(ornikarId, beforeMigration());

    await migrateCodeConfigOptions(stores);

    const document = await stores.accountOptions.findByKey(ornikarId);
    const options = document!.options;
    const isIgnored = (name: string): boolean =>
      matchesAnyNamePattern(options.ignoredRepositories, name);
    expect(isIgnored("infra-config")).toBe(true);
    expect(isIgnored("devenv")).toBe(true);
    expect(isIgnored("shared-config")).toBe(false);
    expect(isIgnored("old-devenv")).toBe(false);
    expect(
      matchesAnyNamePattern(options.disableBypassMergeFor, "shared-configs"),
    ).toBe(true);
    expect(
      matchesAnyNamePattern(options.disableBypassMergeFor, "circleci-orbs"),
    ).toBe(true);
    expect(matchesAnyNamePattern(options.disableBypassMergeFor, "api")).toBe(
      false,
    );
    expect(
      matchesAnyNamePattern(options.checksAllowedToFail, "codecov/patch"),
    ).toBe(true);
    expect(options.botUsers).toEqual([
      { id: 14_128_401, login: "michael-robot" },
    ]);
  });

  it("gives every other account the defaults, and keeps options migrated already", async () => {
    await insert(1, beforeMigration());
    const migrated = { ...defaultAccountOptions, disableAutoMerge: true };
    await insert(reviewflowId, migrated);

    await migrateCodeConfigOptions(stores);

    const other = await stores.accountOptions.findByKey(1);
    const reviewflow = await stores.accountOptions.findByKey(reviewflowId);
    expect(other?.options).toEqual(defaultAccountOptions);
    expect(reviewflow?.options).toEqual(migrated);
  });
});
