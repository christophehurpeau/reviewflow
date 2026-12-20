import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaultAccountOptions } from "@reviewflow/modules";
import { migrateAccountOptions } from "./accountOptionsMigration.ts";
import type { TestMongoStores } from "./tests/testMongoStores.ts";
import { createTestMongoStores } from "./tests/testMongoStores.ts";

const elaxEnergieId = 82_395_650;
const christophehurpeauId = 302_891;
const migratedIds = [
  elaxEnergieId,
  14_105_587,
  christophehurpeauId,
  15_292_532,
  64_312_233,
];

describe("migrateAccountOptions", () => {
  let stores: TestMongoStores;

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("inserts the snapshot, ids resolved, and skips an existing document", async () => {
    const existing = await stores.accountOptions.insertOne({
      _id: christophehurpeauId,
      accountType: "User",
      options: { ...defaultAccountOptions, cleanTitle: false },
      changedBy: {
        id: christophehurpeauId,
        login: "christophehurpeau",
        at: new Date(0),
        via: "webapp",
      },
    });

    await migrateAccountOptions(stores);

    const documents = await stores.accountOptions.findAll({});
    expect(documents.map(({ _id }) => _id).toSorted()).toEqual(
      migratedIds.toSorted(),
    );
    expect(await stores.accountOptions.findByKey(christophehurpeauId)).toEqual(
      existing,
    );
    expect(await stores.accountOptions.findByKey(elaxEnergieId)).toMatchObject({
      accountType: "Organization",
      changedBy: { id: elaxEnergieId, login: "Elax-Energie", via: "migration" },
      options: {
        autoAssignToCreator: true,
        cleanTitle: "conventionalCommit",
        lintPullRequestTitleWithConventionalCommit: [
          { id: 360_665_669, name: "aquastats" },
        ],
        requiresReviewRequest: true,
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [{ id: 360_665_669, name: "aquastats" }],
            commitAuthorsTeams: [{ id: 9_061_546, name: "devs" }],
          },
        ],
        autoApproveLabel: {
          authors: [{ id: 29_139_614, login: "renovate[bot]" }],
        },
      },
    });
  });

  it("changes nothing when run again", async () => {
    const before = await stores.accountOptions.findAll({});
    await migrateAccountOptions(stores);
    expect(await stores.accountOptions.findAll({})).toEqual(before);
  });

  it("indexes the documents on their sync repository id", async () => {
    const indexes = await stores.db.collection("accountOptions").indexes();
    expect(indexes.map(({ name }) => name)).toContain(
      "repositorySync.repository.id_1",
    );
  });
});
