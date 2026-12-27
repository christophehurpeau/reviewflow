import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { LabelsSync } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import type { Probot } from "probot";
import { ProbotOctokit } from "probot";
import { nock } from "../tests/setup.ts";
import {
  maxAttempts,
  runLabelsSyncStep,
  stepIntervalMs,
} from "./runLabelsSyncStep.ts";

const installationId = 7;
const account = {
  id: 64_312_233,
  login: "reviewflow",
  type: "Organization" as const,
};
const repository = {
  id: 42,
  name: "reviewflow-test",
  full_name: "reviewflow/reviewflow-test",
  archived: false,
  owner: { id: account.id, login: account.login, type: "Organization" },
};
const github = "https://api.github.com";

const mockRateLimit = (remaining = 4000): void => {
  nock(github)
    .get("/rate_limit")
    .reply(200, {
      resources: {
        core: { limit: 5000, remaining, reset: 2_000_000_000, used: 0 },
      },
    });
};

const mockRepository = (reply: object | null): void => {
  const scope = nock(github).get(`/repositories/${repository.id}`);
  if (reply) scope.reply(200, reply);
  else scope.reply(404, { message: "Not Found" });
};

let stores: TestMongoStores;

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

describe("runLabelsSyncStep", () => {
  const octokit = new ProbotOctokit({
    auth: { token: "test" },
    retry: { enabled: false },
    throttle: { enabled: false },
  });
  const auth = vi.fn(() => Promise.resolve(octokit));
  const syncRepositoryLabels = vi.fn(() => Promise.resolve());
  const log = { info: vi.fn(), error: vi.fn() } as unknown as Probot["log"];

  const insertJob = (overrides: Partial<LabelsSync> = {}) =>
    stores.labelsSyncs.insertOne({
      _id: repository.id,
      installationId,
      account,
      attempts: 0,
      nextAttemptAt: new Date(),
      ...overrides,
    });

  const run = (job: LabelsSync): Promise<void> =>
    runLabelsSyncStep({
      mongoStores: stores,
      job,
      auth,
      log,
      syncRepositoryLabels,
    });

  const findJob = () => stores.labelsSyncs.findByKey(repository.id);

  beforeEach(async () => {
    vi.clearAllMocks();
    nock.disableNetConnect();
    await Promise.all([
      stores.labelsSyncs.deleteMany({}),
      stores.orgs.deleteMany({}),
    ]);
    await stores.orgs.insertOne({
      _id: account.id,
      login: account.login,
      installationId,
      status: "active",
    } as any);
  });

  afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
  });

  it("syncs the labels of the repository, drops the job and paces the installation", async () => {
    const job = await insertJob();
    const otherJob = await stores.labelsSyncs.insertOne({
      _id: 43,
      installationId,
      account,
      attempts: 0,
      nextAttemptAt: new Date(),
    });
    mockRateLimit();
    mockRepository(repository);

    const before = Date.now();
    await run(job);

    expect(syncRepositoryLabels).toHaveBeenCalledWith(
      octokit,
      job,
      expect.objectContaining({ id: repository.id }),
    );
    expect(await findJob()).toBeUndefined();
    const postponed = await stores.labelsSyncs.findByKey(otherJob._id);
    expect(postponed?.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(
      before + stepIntervalMs,
    );
  });

  it("keeps a job enqueued again while it ran", async () => {
    const job = await insertJob();
    mockRateLimit();
    mockRepository(repository);
    syncRepositoryLabels.mockImplementationOnce(async () => {
      await stores.labelsSyncs.partialUpdateByKey(repository.id, {
        $set: { nextAttemptAt: new Date(job.nextAttemptAt.getTime() + 1) },
      });
    });

    await run(job);

    expect(await findJob()).toBeDefined();
  });

  it.each([
    ["deleted", null],
    ["archived", { ...repository, archived: true }],
    [
      "transferred",
      { ...repository, owner: { id: 1, login: "other", type: "User" } },
    ],
  ])("drops the job of a repository %s since", async (_, reply) => {
    const job = await insertJob();
    mockRateLimit();
    mockRepository(reply);

    await run(job);

    expect(syncRepositoryLabels).not.toHaveBeenCalled();
    expect(await findJob()).toBeUndefined();
  });

  it("waits for the rate limit to reset when it is under the reserve", async () => {
    const job = await insertJob();
    mockRateLimit(100);

    await run(job);

    expect(syncRepositoryLabels).not.toHaveBeenCalled();
    const postponed = await findJob();
    expect(postponed?.nextAttemptAt).toEqual(new Date(2_000_000_000 * 1000));
  });

  it("retries a failed sync later, and gives up after the last attempt", async () => {
    syncRepositoryLabels.mockRejectedValue(new Error("boom"));
    mockRateLimit();
    mockRepository(repository);

    await run(await insertJob());
    const retried = await findJob();
    expect(retried?.attempts).toBe(1);

    await stores.labelsSyncs.deleteMany({});
    mockRateLimit();
    mockRepository(repository);
    await run(await insertJob({ attempts: maxAttempts - 1 }));
    expect(await findJob()).toBeUndefined();

    syncRepositoryLabels.mockReset();
  });

  it("counts an attempt when GitHub refuses the installation a token", async () => {
    auth.mockRejectedValueOnce(new Error("suspended"));

    await run(await insertJob());

    const heldJob = await findJob();
    expect(heldJob?.attempts).toBe(1);
    expect(heldJob?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("drops the job of an org installed again since", async () => {
    await stores.orgs.partialUpdateByKey(account.id, {
      $set: { installationId: installationId + 1 },
    });

    await run(await insertJob());

    expect(await findJob()).toBeUndefined();
    expect(auth).not.toHaveBeenCalled();
  });
});
