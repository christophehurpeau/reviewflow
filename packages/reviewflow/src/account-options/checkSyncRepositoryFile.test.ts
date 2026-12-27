import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { AccountOptionsDocument } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import {
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import type { AccountOptions } from "@reviewflow/modules";
import type { AccountOptionsOctokit } from "./syncRepositoryGithub.ts";

vi.mock("../context/accountContexts.ts", () => ({
  reloadAccountOptions: vi.fn(() => Promise.resolve()),
}));

// the test setup loads the app, which already evaluated the real account
// context: only fresh copies import the mock
vi.resetModules();
const { createTestMongoStores } = await import("@reviewflow/core/tests");
const { checkSyncRepositoryFile } =
  await import("./checkSyncRepositoryFile.ts");

const accountId = 1;
const repositoryId = 100;

const storedOptions: AccountOptions = {
  ...defaultAccountOptions,
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: false,
  requiresReviewRequest: false,
  labels: defaultAccountLabels,
};

let stores: TestMongoStores;

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

beforeEach(async () => {
  vi.clearAllMocks();
  await Promise.all([
    stores.accountOptions.deleteMany({}),
    stores.db.collection("repositories").deleteMany({}),
  ]);
  await stores.repositories.insertOne({
    _id: repositoryId,
    account: { id: accountId, login: "reviewflow", type: "Organization" },
    fullName: "reviewflow/settings",
    emoji: "",
    settings: { defaultBranch: "main" },
  });
});

const syncedDocument = (
  repositorySync: Partial<
    NonNullable<AccountOptionsDocument["repositorySync"]>
  > = {},
) => ({
  _id: accountId,
  accountType: "Organization" as const,
  options: storedOptions,
  changedBy: {
    id: 7,
    login: "owner",
    at: new Date("2026-12-01T00:00:00Z"),
    via: "webapp" as const,
  },
  repositorySync: {
    repository: { id: repositoryId, name: "settings" },
    blobSha: "stored-blob",
    commitSha: "stored-commit",
    ...repositorySync,
  },
});

const storedDocument = () => stores.accountOptions.findByKey(accountId);

const notFound = (): Error =>
  Object.assign(new Error("Not Found"), { status: 404 });

interface FakeGithubOptions {
  /** `null`: no file */
  fileBlobSha?: string | null;
  isPrivate?: boolean;
  isArchived?: boolean;
}

const createGithub = ({
  fileBlobSha = "stored-blob",
  isPrivate = true,
  isArchived = false,
}: FakeGithubOptions = {}) => {
  const get = vi.fn(() =>
    Promise.resolve({
      data: {
        id: repositoryId,
        name: "settings",
        private: isPrivate,
        archived: isArchived,
        default_branch: "main",
        owner: { id: accountId, login: "reviewflow" },
      },
    }),
  );
  const getContent = vi.fn(() =>
    fileBlobSha === null
      ? Promise.reject(notFound())
      : Promise.resolve({ data: { type: "file", sha: fileBlobSha } }),
  );
  const listCommits = vi.fn(() =>
    Promise.resolve({ data: [{ sha: "file-commit" }] }),
  );
  const octokit = {
    rest: {
      repos: { get, getContent, listCommits },
      users: { getByUsername: vi.fn() },
    },
  } as unknown as AccountOptionsOctokit;
  return { octokit, get, getContent };
};

const check = (octokit: AccountOptionsOctokit) =>
  checkSyncRepositoryFile({ mongoStores: stores, octokit, accountId });

describe("checkSyncRepositoryFile", () => {
  it("reads nothing for an account without sync", async () => {
    const { octokit, get } = createGithub();

    await check(octokit);

    expect(get).not.toHaveBeenCalled();
  });

  it("reads nothing when asked about a repository the account does not sync with", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, get } = createGithub({ fileBlobSha: "other-blob" });

    await checkSyncRepositoryFile(
      { mongoStores: stores, octokit, accountId },
      { onlyRepositoryId: repositoryId + 1 },
    );

    expect(get).not.toHaveBeenCalled();
  });

  it("records nothing when the file holds the stored blob", async () => {
    const syncedAt = new Date("2026-12-01T00:00:00Z");
    await stores.accountOptions.insertOne(syncedDocument({ syncedAt }));
    const { octokit, getContent } = createGithub();

    await check(octokit);

    expect(getContent).toHaveBeenCalledWith({
      owner: "reviewflow",
      repo: "settings",
      path: "reviewflow.json",
      ref: "main",
    });
    const stored = await storedDocument();
    expect(stored?.repositorySync?.divergence).toBeUndefined();
    expect(stored?.repositorySync?.syncedAt).toEqual(syncedAt);
  });

  it.each([
    ["changed", "other-blob"],
    ["removed", null],
  ])(
    "records a divergence when the file was %s, without importing it",
    async (_, fileBlobSha) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({ fileBlobSha });

      await check(octokit);

      const document = await storedDocument();
      expect(document?.repositorySync?.divergence).toEqual({
        reason:
          "reviewflow.json changed in the repository without reviewflow applying it",
        commitSha: "file-commit",
        at: expect.any(Date),
      });
      expect(document?.options).toEqual(storedOptions);
      expect(document?.repositorySync?.blobSha).toBe("stored-blob");
    },
  );

  it("keeps a divergence already recorded", async () => {
    const divergence = {
      reason: "earlier",
      at: new Date("2026-12-01T00:00:00Z"),
      commitSha: "old",
    };
    await stores.accountOptions.insertOne(syncedDocument({ divergence }));
    const { octokit, get } = createGithub({ fileBlobSha: "other-blob" });

    await check(octokit);

    expect(get).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.repositorySync?.divergence).toEqual(divergence);
  });

  it("completes a pending write the file holds", async () => {
    const pendingOptions = { ...storedOptions, cleanTitle: false };
    await stores.accountOptions.insertOne(
      syncedDocument({
        pending: {
          blobSha: "pending-blob",
          options: pendingOptions,
          changedBy: syncedDocument().changedBy,
        },
      }),
    );
    const { octokit } = createGithub({ fileBlobSha: "pending-blob" });

    await check(octokit);

    const document = await storedDocument();
    expect(document?.options).toEqual(pendingOptions);
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: "pending-blob",
      commitSha: "file-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("disables the sync of a repository made public meanwhile", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, getContent } = createGithub({ isPrivate: false });

    await check(octokit);

    expect(getContent).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.repositorySync?.disabled).toEqual({
      reason: "reviewflow/settings is public",
      at: expect.any(Date),
    });
    expect(document?.repositorySync?.divergence).toBeUndefined();
  });

  it("disables the sync of a repository archived meanwhile", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, getContent } = createGithub({ isArchived: true });

    await check(octokit);

    expect(getContent).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.repositorySync?.disabled).toEqual({
      reason: "reviewflow/settings is archived",
      at: expect.any(Date),
    });
  });
});
