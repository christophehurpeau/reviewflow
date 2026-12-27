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
import type { RepositoryImport } from "@reviewflow/core";
import { createTestMongoStores } from "@reviewflow/core/tests";
import type { TestMongoStores } from "@reviewflow/core/tests";
import type { Probot } from "probot";
import { ProbotOctokit } from "probot";
import { createEmptyReviews } from "../events/pr-handlers/utils/groupReviewsWithState.ts";
import { nock } from "../tests/setup.ts";
import {
  maxAttempts,
  runRepositoryImportStep,
  stepIntervalMs,
} from "./runRepositoryImportStep.ts";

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

const createJob = (
  overrides: Partial<RepositoryImport> = {},
): Omit<RepositoryImport, "created" | "updated"> => ({
  _id: repository.id,
  installationId,
  account,
  fullName: repository.full_name,
  sender: { id: 1, login: "jane-doe", type: "User" },
  pendingPrNumbers: null,
  attempts: 0,
  nextAttemptAt: new Date(),
  ...overrides,
});

const mockRateLimit = (remaining = 4000): void => {
  nock(github)
    .get("/rate_limit")
    .reply(200, {
      resources: {
        core: { limit: 5000, remaining, reset: 2_000_000_000, used: 0 },
      },
    });
};

let stores: TestMongoStores;

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

describe("runRepositoryImportStep", () => {
  const octokit = new ProbotOctokit({
    auth: { token: "test" },
    retry: { enabled: false },
    throttle: { enabled: false },
  });
  const auth = vi.fn(() => Promise.resolve(octokit));
  const storeRepository = vi.fn(() => Promise.resolve({ shouldIgnore: false }));
  const importPullRequest = vi.fn(() => Promise.resolve());
  const log = { info: vi.fn(), error: vi.fn() } as unknown as Probot["log"];

  const insertJob = (overrides: Partial<RepositoryImport> = {}) =>
    stores.repositoryImports.insertOne(createJob(overrides));

  const run = async (job: RepositoryImport): Promise<void> => {
    await runRepositoryImportStep({
      mongoStores: stores,
      job,
      auth,
      log,
      storeRepository,
      importPullRequest,
    });
  };

  const findJob = () => stores.repositoryImports.findByKey(repository.id);

  beforeEach(async () => {
    vi.clearAllMocks();
    nock.disableNetConnect();
    await Promise.all([
      stores.repositoryImports.deleteMany({}),
      stores.orgs.deleteMany({}),
      stores.users.deleteMany({}),
      stores.prs.deleteMany({}),
    ]);
  });

  afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
  });

  it("drops the job of an org installed again since", async () => {
    await stores.orgs.insertOne({
      _id: account.id,
      login: account.login,
      installationId: installationId + 1,
      status: "active",
    } as any);
    const job = await insertJob();

    await run(job);

    expect(await findJob()).toBeUndefined();
    expect(auth).not.toHaveBeenCalled();
  });

  it("holds the jobs of a suspended installation", async () => {
    await stores.orgs.insertOne({
      _id: account.id,
      login: account.login,
      installationId,
      status: "suspended",
    } as any);
    const job = await insertJob();

    await run(job);

    const heldJob = await findJob();
    expect(heldJob?.nextAttemptAt.getTime()).toBeGreaterThan(
      Date.now() + stepIntervalMs,
    );
    expect(auth).not.toHaveBeenCalled();
  });

  it("holds the jobs of a suspended personal installation", async () => {
    await stores.users.insertOne({
      _id: 99,
      login: "jane-doe",
      type: "User",
      installationId,
      status: "suspended",
    } as any);
    const job = await insertJob({
      account: { id: 99, login: "jane-doe", type: "User" },
    });

    await run(job);

    expect(auth).not.toHaveBeenCalled();
    const heldJob = await findJob();
    expect(heldJob?.nextAttemptAt.getTime()).toBeGreaterThan(
      Date.now() + stepIntervalMs,
    );
  });

  it("postpones the installation and counts an attempt when GitHub refuses it a token", async () => {
    auth.mockRejectedValueOnce(new Error("suspended"));

    await run(await insertJob());

    const heldJob = await findJob();
    expect(heldJob?.attempts).toBe(1);
    expect(heldJob?.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("drops the job of a repository transferred to another account", async () => {
    mockRateLimit();
    nock("https://api.github.com")
      .get(`/repositories/${repository.id}`)
      .reply(200, { ...repository, owner: { id: 12, login: "other" } });

    await run(await insertJob());

    expect(await findJob()).toBeUndefined();
    expect(storeRepository).not.toHaveBeenCalled();
  });

  it("holds every job of the installation until the rate limit resets when under the reserve", async () => {
    const job = await insertJob();
    await stores.repositoryImports.insertOne(createJob({ _id: 43 }));
    mockRateLimit(1000);

    await run(job);

    const jobs = await stores.repositoryImports.findAll({ installationId });
    expect(jobs.map(({ nextAttemptAt }) => nextAttemptAt)).toEqual([
      new Date(2_000_000_000_000),
      new Date(2_000_000_000_000),
    ]);
    expect(storeRepository).not.toHaveBeenCalled();
  });

  it("stores the repository and lists its open pull requests not stored yet", async () => {
    await stores.prs.insertOne({
      account,
      repo: { id: repository.id, name: repository.name },
      pr: { number: 2 },
      commentId: 1,
      title: "stored",
      isClosed: false,
      isDraft: false,
      reviews: createEmptyReviews(),
      assignees: [],
    });
    const job = await insertJob();
    mockRateLimit();
    nock(github)
      .get(`/repositories/${repository.id}`)
      .reply(200, repository)
      .get(`/repos/${repository.full_name}/pulls`)
      .query({ state: "open", per_page: 100 })
      .reply(200, [{ number: 3 }, { number: 2 }, { number: 1 }]);

    await run(job);

    expect(storeRepository).toHaveBeenCalledWith(
      octokit,
      expect.objectContaining({ _id: repository.id }),
      repository,
    );
    const updatedJob = await findJob();
    expect(updatedJob?.pendingPrNumbers).toEqual([3, 1]);
    expect(updatedJob?.nextAttemptAt.getTime()).toBeGreaterThanOrEqual(
      Date.now() + stepIntervalMs - 1000,
    );
  });

  it("drops the job of a repository reviewflow ignores, without listing its pull requests", async () => {
    storeRepository.mockResolvedValueOnce({ shouldIgnore: true });
    const job = await insertJob();
    mockRateLimit();
    nock(github).get(`/repositories/${repository.id}`).reply(200, repository);

    await run(job);

    expect(await findJob()).toBeUndefined();
  });

  it("drops the job of a repository the installation no longer reaches", async () => {
    const job = await insertJob();
    mockRateLimit();
    nock(github).get(`/repositories/${repository.id}`).reply(404);

    await run(job);

    expect(await findJob()).toBeUndefined();
    expect(storeRepository).not.toHaveBeenCalled();
  });

  it("imports the next open pull request", async () => {
    const job = await insertJob({ pendingPrNumbers: [3, 1] });
    mockRateLimit();
    nock(github)
      .get(`/repositories/${repository.id}`)
      .reply(200, repository)
      .get(`/repos/${repository.full_name}/pulls/3`)
      .reply(200, { number: 3, state: "open" });

    await run(job);

    expect(importPullRequest).toHaveBeenCalledWith(
      octokit,
      expect.objectContaining({ _id: repository.id }),
      repository,
      { number: 3, state: "open" },
    );
    const updatedJob = await findJob();
    expect(updatedJob?.pendingPrNumbers).toEqual([1]);
  });

  it("skips a pull request closed meanwhile, and drops the job after the last one", async () => {
    const job = await insertJob({ pendingPrNumbers: [1] });
    mockRateLimit();
    nock(github)
      .get(`/repositories/${repository.id}`)
      .reply(200, repository)
      .get(`/repos/${repository.full_name}/pulls/1`)
      .reply(200, { number: 1, state: "closed" });

    await run(job);

    expect(importPullRequest).not.toHaveBeenCalled();
    expect(await findJob()).toBeUndefined();
  });

  it("retries a failed pull request later", async () => {
    importPullRequest.mockRejectedValueOnce(new Error("boom"));
    const job = await insertJob({ pendingPrNumbers: [3, 1] });
    mockRateLimit();
    nock(github)
      .get(`/repositories/${repository.id}`)
      .reply(200, repository)
      .get(`/repos/${repository.full_name}/pulls/3`)
      .reply(200, { number: 3, state: "open" });

    await run(job);

    const updatedJob = await findJob();
    expect(updatedJob?.pendingPrNumbers).toEqual([3, 1]);
    expect(updatedJob?.attempts).toBe(1);
    expect(updatedJob?.nextAttemptAt.getTime()).toBeGreaterThan(
      Date.now() + stepIntervalMs,
    );
  });

  it("gives up a pull request that keeps failing", async () => {
    importPullRequest.mockRejectedValueOnce(new Error("boom"));
    const job = await insertJob({
      pendingPrNumbers: [3, 1],
      attempts: maxAttempts - 1,
    });
    mockRateLimit();
    nock(github)
      .get(`/repositories/${repository.id}`)
      .reply(200, repository)
      .get(`/repos/${repository.full_name}/pulls/3`)
      .reply(200, { number: 3, state: "open" });

    await run(job);

    const updatedJob = await findJob();
    expect(updatedJob?.pendingPrNumbers).toEqual([1]);
    expect(updatedJob?.attempts).toBe(0);
  });
});
