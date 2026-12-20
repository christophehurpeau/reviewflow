import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AccountLabels, AccountOptions } from "@reviewflow/modules";
import {
  checkAccountLabels,
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import { migrateAccountLabels } from "./labelsMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const elaxEnergieId = 82_395_650;
const ornikarId = 14_105_587;
const migratedIds = [elaxEnergieId, ornikarId, 302_891, 15_292_532, 64_312_233];

const changedBy = {
  id: 10,
  login: "owner",
  at: new Date(0),
  via: "migration" as const,
};

const withoutLabels = (): AccountOptions => {
  const { labels: _labels, ...options } = defaultAccountOptions;
  return options as AccountOptions;
};

const storedLabels: AccountLabels = {
  roles: {},
  extra: [{ name: "kept", color: "#000000" }],
  toRemove: [],
};

describe("migrateAccountLabels", () => {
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

  it("gives each migrated account labels that hold, and the others the defaults", async () => {
    for (const id of [...migratedIds, 1]) {
      await stores.accountOptions.insertOne({
        _id: id,
        accountType: "Organization",
        options: withoutLabels(),
        changedBy,
      });
    }

    await migrateAccountLabels(stores);

    for (const id of migratedIds) {
      const document = await stores.accountOptions.findByKey(id);
      expect(document?.options.labels).toBeDefined();
      expect(checkAccountLabels(document!.options.labels)).toBeNull();
    }
    const elaxEnergie = await stores.accountOptions.findByKey(elaxEnergieId);
    const ornikar = await stores.accountOptions.findByKey(ornikarId);
    const other = await stores.accountOptions.findByKey(1);
    expect(elaxEnergie?.options.labels.roles["merge/automerge"]?.name).toBe(
      ":vertical_traffic_light: automerge",
    );
    expect(ornikar?.options.labels.roles["merge/automerge"]?.name).toBe(
      ":soon: automerge",
    );
    expect(other?.options.labels).toEqual(defaultAccountLabels);
  });

  it("keeps stored labels and fills the options pending a commit", async () => {
    await stores.accountOptions.insertOne({
      _id: elaxEnergieId,
      accountType: "Organization",
      options: { ...defaultAccountOptions, labels: storedLabels },
      changedBy,
      repositorySync: {
        repository: { id: 2, name: "settings" },
        blobSha: "blob",
        commitSha: "commit",
        pending: { blobSha: "next", options: withoutLabels(), changedBy },
      },
    });

    await migrateAccountLabels(stores);

    const document = await stores.accountOptions.findByKey(elaxEnergieId);
    expect(document?.options.labels).toEqual(storedLabels);
    expect(
      document?.repositorySync?.pending?.options.labels.roles[
        "merge/automerge"
      ],
    ).toBeDefined();
  });
});
