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
import type { TestMongoStores } from "@reviewflow/core/tests";
import type { Probot } from "probot";
import { ProbotOctokit } from "probot";
import type { AppContext } from "../context/AppContext.ts";
import type { RunRepositoryImportStepOptions } from "./runRepositoryImportStep.ts";

const runRepositoryImportStep = vi.fn(
  async ({ mongoStores, job }: RunRepositoryImportStepOptions) => {
    await mongoStores.repositoryImports.deleteMany({ _id: job._id });
  },
);
const updateHome = vi.fn();

vi.mock("./runRepositoryImportStep.ts", () => ({ runRepositoryImportStep }));
vi.mock("../context/repoContext.ts", () => ({
  obtainRepoContext: vi.fn(() => ({
    shouldIgnore: false,
    getMembersForTeams: () => Promise.resolve([]),
    slack: { updateHome },
  })),
}));

// the test setup loads the app, which already evaluated the real modules:
// only fresh copies import the mocks
vi.resetModules();
const { createTestMongoStores } = await import("@reviewflow/core/tests");
const { createRepositoryImportWorker } =
  await import("./createRepositoryImportWorker.ts");

const account = {
  id: 64_312_233,
  login: "reviewflow",
  type: "Organization" as const,
};
const sender = { id: 1, login: "jane-doe", type: "User" };

let stores: TestMongoStores;

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

describe("createRepositoryImportWorker", () => {
  const receive = vi.fn(() => Promise.resolve());
  const probot = {
    receive,
    auth: vi.fn(),
    log: { info: vi.fn(), error: vi.fn() },
  } as unknown as Probot;
  let worker: ReturnType<typeof createRepositoryImportWorker>;

  beforeEach(async () => {
    vi.clearAllMocks();
    await stores.repositoryImports.deleteMany({});
    worker = createRepositoryImportWorker(probot, stores);
  });

  afterEach(() => {
    worker.stop();
  });

  it("resumes on start the jobs stored before a restart", async () => {
    await stores.repositoryImports.insertOne({
      _id: 42,
      installationId: 7,
      account,
      fullName: "reviewflow/reviewflow-test",
      sender,
      pendingPrNumbers: [3],
      attempts: 0,
      nextAttemptAt: new Date(),
    });

    worker.start({} as AppContext);

    await vi.waitFor(() => {
      expect(runRepositoryImportStep).toHaveBeenCalledWith(
        expect.objectContaining({
          job: expect.objectContaining({ _id: 42, pendingPrNumbers: [3] }),
        }),
      );
    });
  });

  it("runs a job as soon as it is enqueued", async () => {
    worker.start({} as AppContext);

    await worker.enqueue({
      installationId: 7,
      account,
      sender,
      repositories: [{ id: 43, full_name: "reviewflow/other" }],
    });

    await vi.waitFor(() => {
      expect(runRepositoryImportStep).toHaveBeenCalledWith(
        expect.objectContaining({
          job: expect.objectContaining({ _id: 43, pendingPrNumbers: null }),
        }),
      );
    });
  });

  it("replays a pull request as edited by the sender who gave the repository", async () => {
    await stores.repositoryImports.insertOne({
      _id: 42,
      installationId: 7,
      account,
      fullName: "reviewflow/reviewflow-test",
      sender,
      pendingPrNumbers: [3],
      attempts: 0,
      nextAttemptAt: new Date(),
    });
    worker.start({} as AppContext);
    await vi.waitFor(() => {
      expect(runRepositoryImportStep).toHaveBeenCalled();
    });
    const [{ importPullRequest, job }] = runRepositoryImportStep.mock.calls[0]!;
    const repository = { id: 42, name: "reviewflow-test" };
    const pullRequest = {
      number: 3,
      user: { id: 5, login: "author" },
      assignees: [],
      requested_reviewers: [{ id: 6, login: "reviewer" }],
    };

    await importPullRequest(
      new ProbotOctokit(),
      job,
      repository as any,
      pullRequest as any,
    );

    expect(receive).toHaveBeenCalledWith({
      id: "repository-import-42-3",
      name: "pull_request",
      payload: expect.objectContaining({
        action: "edited",
        changes: {},
        pull_request: pullRequest,
        repository,
        installation: { id: 7 },
        sender,
      }),
    });
    expect(updateHome).toHaveBeenCalledWith({ id: 5, login: "author" });
    expect(updateHome).toHaveBeenCalledWith({ id: 6, login: "reviewer" });
  });
});
