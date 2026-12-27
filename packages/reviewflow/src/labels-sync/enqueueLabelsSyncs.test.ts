import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import type { AccountLabels } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import {
  enqueueLabelsSyncs,
  enqueueLabelsSyncsIfChanged,
} from "./enqueueLabelsSyncs.ts";

const accountId = 10;
const installationId = 7;
const account = {
  id: accountId,
  login: "reviewflow",
  type: "Organization" as const,
};

const otherLabels: AccountLabels = {
  roles: {},
  extra: [{ name: "bug", color: "#d44148" }],
  toRemove: [],
};

let stores: TestMongoStores;

const insertRepository = (id: number, archived?: boolean) =>
  stores.repositories.insertOne({
    _id: id,
    account,
    fullName: `reviewflow/repo-${id}`,
    emoji: "",
    settings: { defaultBranch: "main" },
    ...(archived === undefined ? {} : { archived }),
  });

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

beforeEach(async () => {
  await Promise.all([
    stores.labelsSyncs.deleteMany({}),
    stores.repositories.deleteMany({}),
    stores.orgs.deleteMany({}),
    stores.accountOptions.deleteMany({}),
  ]);
  await stores.orgs.insertOne({
    _id: accountId,
    login: "reviewflow",
    installationId,
    status: "active",
  } as any);
  await Promise.all([
    insertRepository(1),
    insertRepository(2, false),
    insertRepository(3, true),
    stores.repositories.insertOne({
      _id: 4,
      account: { id: 99, login: "other", type: "Organization" },
      fullName: "other/repo",
      emoji: "",
      settings: { defaultBranch: "main" },
    } as any),
  ]);
});

const jobIds = async (): Promise<number[]> => {
  const jobs = await stores.labelsSyncs.findAll({});
  return jobs.map(({ _id }) => _id).toSorted();
};

describe("enqueueLabelsSyncs", () => {
  it("enqueues every repository of the account but the archived ones", async () => {
    await enqueueLabelsSyncs(stores, accountId, "Organization");

    expect(await jobIds()).toEqual([1, 2]);
    expect(await stores.labelsSyncs.findByKey(1)).toMatchObject({
      installationId,
      account,
      attempts: 0,
    });
  });

  it("starts a job not run yet over", async () => {
    await stores.labelsSyncs.insertOne({
      _id: 1,
      installationId,
      account,
      attempts: 3,
      nextAttemptAt: new Date(2099, 0, 1),
    });

    await enqueueLabelsSyncs(stores, accountId, "Organization");

    const job = await stores.labelsSyncs.findByKey(1);
    expect(job?.attempts).toBe(0);
    expect(job?.nextAttemptAt.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("enqueues nothing for an account without installation", async () => {
    await stores.orgs.partialUpdateByKey(accountId, {
      $unset: { installationId: true },
    });

    await enqueueLabelsSyncs(stores, accountId, "Organization");

    expect(await jobIds()).toEqual([]);
  });
});

describe("enqueueLabelsSyncsIfChanged", () => {
  const storeOptions = (labels: AccountLabels) =>
    stores.accountOptions.insertOne({
      _id: accountId,
      accountType: "Organization",
      options: { ...defaultAccountOptions, labels },
      changedBy: { id: 1, login: "owner", at: new Date(), via: "webapp" },
    });

  it("enqueues the repositories once the labels changed", async () => {
    await storeOptions(otherLabels);

    await enqueueLabelsSyncsIfChanged(
      stores,
      accountId,
      defaultAccountOptions.labels,
    );

    expect(await jobIds()).toEqual([1, 2]);
  });

  it("enqueues nothing while the labels are the same", async () => {
    await storeOptions(otherLabels);

    await enqueueLabelsSyncsIfChanged(
      stores,
      accountId,
      structuredClone(otherLabels),
    );

    expect(await jobIds()).toEqual([]);
  });
});
