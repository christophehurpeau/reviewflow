import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  AccountOptionsChangedBy,
  AccountOptionsDocument,
} from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import type { AccountOptions } from "@reviewflow/modules";
import {
  defaultAccountLabels,
  defaultAccountOptions,
  renderSyncRepositoryReadme,
  serializeAccountOptionsFile,
} from "@reviewflow/modules";
import { accountOptionsSchemaUrl, accountOptionsUrl } from "../webappUrl.ts";
import { computeGitBlobSha } from "./gitBlobSha.ts";
import type { AccountOptionsOctokit } from "./syncRepositoryGithub.ts";

vi.mock("../context/accountContexts.ts", () => ({
  reloadAccountOptions: vi.fn(() => Promise.resolve()),
}));

// the test setup loads the app, which already evaluated the real account
// context: only fresh copies import the mock
vi.resetModules();
const { reloadAccountOptions } = await import("../context/accountContexts.ts");
const { createTestMongoStores } = await import("@reviewflow/core/tests");
const {
  enableRepositorySync,
  overwriteSyncRepository,
  removeRepositorySync,
  saveAccountOptions,
} = await import("./writeAccountOptions.ts");

const accountId = 1;
const repositoryId = 100;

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
    stores.orgs.deleteMany({}),
    stores.labelsSyncs.deleteMany({}),
  ]);
  await stores.repositories.insertOne({
    _id: repositoryId,
    account: { id: accountId, login: "reviewflow", type: "Organization" },
    fullName: "reviewflow/settings",
    emoji: "",
    settings: { defaultBranch: "main" },
  });
});

const changedBy: AccountOptionsChangedBy = {
  id: 7,
  login: "owner",
  at: new Date("2026-12-01T00:00:00Z"),
  via: "webapp",
};

const previousOptions: AccountOptions = {
  ...defaultAccountOptions,
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: false,
  requiresReviewRequest: false,
  labels: defaultAccountLabels,
};

const newOptions: AccountOptions = {
  ...previousOptions,
  requiresReviewRequest: true,
};

const newContent = serializeAccountOptionsFile(
  newOptions,
  accountOptionsSchemaUrl(),
);
const newBlobSha = computeGitBlobSha(newContent);

const unsyncedDocument = (options = previousOptions) => ({
  _id: accountId,
  accountType: "Organization" as const,
  options,
  changedBy: { ...changedBy, via: "migration" as const },
});

const syncedDocument = (
  repositorySync: Partial<
    NonNullable<AccountOptionsDocument["repositorySync"]>
  > = {},
) => ({
  ...unsyncedDocument(),
  repositorySync: {
    repository: { id: repositoryId, name: "settings" },
    blobSha: "stored-blob",
    commitSha: "stored-commit",
    ...repositorySync,
  },
});

const notFound = (): Error =>
  Object.assign(new Error("Not Found"), { status: 404 });

interface FakeGithubOptions {
  repository?: Partial<{
    id: number;
    private: boolean;
    archived: boolean;
    owner: { id: number; login: string };
  }> | null;
  /** `null`: no file, `"directory"`: a directory has the file's path */
  fileBlobSha?: string | null;
  commitError?: { status: number; message: string };
  onCommit?: () => Promise<void>;
  /** whether the repository has a readme */
  readme?: boolean;
  /** whether the repository has a `reviewflow.md` */
  optionsReadme?: boolean;
  /** the rules of the default branch */
  branchRules?: { type: string; ruleset_id?: number }[];
  /** the rulesets by id, absent ones answer 404 */
  rulesets?: Record<
    number,
    { name: string; current_user_can_bypass?: string } | undefined
  >;
}

const createGithub = ({
  repository = {},
  fileBlobSha = "stored-blob",
  commitError,
  onCommit,
  readme = true,
  optionsReadme = true,
  branchRules = [],
  rulesets = {},
}: FakeGithubOptions = {}) => {
  const getBranchRules = vi.fn(() => Promise.resolve({ data: branchRules }));
  const getRepoRuleset = vi.fn(({ ruleset_id }: { ruleset_id: number }) => {
    const ruleset = rulesets[ruleset_id];
    return ruleset
      ? Promise.resolve({ data: ruleset })
      : Promise.reject(notFound());
  });
  const get = vi.fn(() =>
    repository === null
      ? Promise.reject(notFound())
      : Promise.resolve({
          data: {
            id: repositoryId,
            name: "settings",
            private: true,
            archived: false,
            default_branch: "main",
            owner: { id: accountId, login: "reviewflow" },
            ...repository,
          },
        }),
  );
  const getContent = vi.fn(({ path }: { path: string }) => {
    if (path === "reviewflow.md") {
      return optionsReadme
        ? Promise.resolve({ data: { type: "file", sha: "readme-blob" } })
        : Promise.reject(notFound());
    }
    if (fileBlobSha === null) return Promise.reject(notFound());
    if (fileBlobSha === "directory") return Promise.resolve({ data: [] });
    return Promise.resolve({ data: { type: "file", sha: fileBlobSha } });
  });
  const getReadme = vi.fn(() =>
    readme
      ? Promise.resolve({ data: { path: "README.md" } })
      : Promise.reject(notFound()),
  );
  const createOrUpdateFileContents = vi.fn(
    async ({ path, content }: { path: string; content: string }) => {
      if (path !== "reviewflow.json") {
        return { data: { content: null, commit: { sha: "readme-commit" } } };
      }
      await onCommit?.();
      if (commitError) {
        throw Object.assign(new Error(commitError.message), {
          status: commitError.status,
        });
      }
      return {
        data: {
          content: {
            sha: computeGitBlobSha(Buffer.from(content, "base64").toString()),
          },
          commit: { sha: "new-commit" },
        },
      };
    },
  );
  const listCommits = vi.fn(() =>
    Promise.resolve({ data: [{ sha: "file-commit" }] }),
  );
  const octokit = {
    rest: {
      repos: {
        get,
        getContent,
        getReadme,
        getBranchRules,
        getRepoRuleset,
        createOrUpdateFileContents,
        listCommits,
      },
      users: { getByUsername: vi.fn() },
    },
  } as unknown as AccountOptionsOctokit;
  return {
    octokit,
    get,
    getContent,
    getReadme,
    getBranchRules,
    getRepoRuleset,
    createOrUpdateFileContents,
    listCommits,
  };
};

const storedDocument = () => stores.accountOptions.findByKey(accountId);

const save = async (octokit: AccountOptionsOctokit, options = newOptions) => {
  const document = await storedDocument();
  await saveAccountOptions({
    mongoStores: stores,
    octokit,
    accountId,
    accountType: "Organization",
    options,
    basedOn: document?.changedBy.at.getTime() ?? null,
    changedBy,
  });
};

describe("saveAccountOptions", () => {
  it("stores the options of an account without document", async () => {
    const { octokit, createOrUpdateFileContents } = createGithub();

    await save(octokit);

    const stored = await storedDocument();
    expect(stored).toMatchObject({
      _id: accountId,
      accountType: "Organization",
      options: newOptions,
      changedBy,
    });
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it.each([
    ["older options", 1],
    ["no options", null],
  ])("refuses a save edited from %s", async (_, basedOn) => {
    await stores.accountOptions.insertOne(unsyncedDocument());
    const { octokit } = createGithub();

    await expect(
      saveAccountOptions({
        mongoStores: stores,
        octokit,
        accountId,
        accountType: "Organization",
        options: newOptions,
        basedOn,
        changedBy,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const document = await storedDocument();
    expect(document?.options).toEqual(unsyncedDocument().options);
    expect(reloadAccountOptions).not.toHaveBeenCalled();
  });

  it("syncs the repositories of the account with the labels it changed", async () => {
    await stores.orgs.insertOne({
      _id: accountId,
      login: "reviewflow",
      installationId: 7,
      status: "active",
    } as any);
    await stores.accountOptions.insertOne(unsyncedDocument());
    const { octokit } = createGithub();

    await save(octokit, newOptions);
    expect(await stores.labelsSyncs.findAll({})).toEqual([]);

    await save(octokit, {
      ...newOptions,
      labels: { roles: {}, extra: [], toRemove: [] },
    });
    expect(await stores.labelsSyncs.findAll({})).toEqual([
      expect.objectContaining({ _id: repositoryId, installationId: 7 }),
    ]);
  });

  it("stores the options without committing when the sync is disabled", async () => {
    const disabled = {
      reason: "reviewflow/settings is public",
      at: new Date(),
    };
    await stores.accountOptions.insertOne(syncedDocument({ disabled }));
    const { octokit, createOrUpdateFileContents } = createGithub();

    await save(octokit);

    const document = await storedDocument();
    expect(document?.options).toEqual(newOptions);
    expect(document?.repositorySync?.disabled).toEqual(disabled);
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it("commits the file over the stored blob, then stores the options", async () => {
    let pendingDuringCommit: unknown;
    const { octokit, createOrUpdateFileContents } = createGithub({
      onCommit: async () => {
        const stored = await storedDocument();
        pendingDuringCommit = stored?.repositorySync?.pending;
      },
    });
    await stores.accountOptions.insertOne(syncedDocument());

    await save(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith({
      owner: "reviewflow",
      repo: "settings",
      path: "reviewflow.json",
      message: "chore: update reviewflow options",
      content: Buffer.from(newContent).toString("base64"),
      branch: "main",
      sha: "stored-blob",
    });
    expect(pendingDuringCommit).toEqual({
      blobSha: newBlobSha,
      options: newOptions,
      changedBy,
    });
    const document = await storedDocument();
    expect(document?.options).toEqual(newOptions);
    expect(document?.changedBy).toEqual(changedBy);
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "new-commit",
      syncedAt: expect.any(Date),
    });
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it("stores the options without a commit when the file would not change", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({ blobSha: newBlobSha }),
    );
    const { octokit, createOrUpdateFileContents } = createGithub();

    await save(octokit);

    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.options).toEqual(newOptions);
    expect(stored?.repositorySync?.syncedAt).toEqual(expect.any(Date));
  });

  it.each([
    [409, "reviewflow.json does not match stored-blob"],
    [422, "Repository rule violations found"],
  ])(
    "refuses the save with GitHub's reason when it answers %i, and clears pending",
    async (status, message) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({ commitError: { status, message } });

      const saving = save(octokit);

      await expect(saving).rejects.toMatchObject({
        status: 409,
        message: `GitHub refused to commit reviewflow/settings: ${message}`,
      });
      const document = await storedDocument();
      expect(document?.options).toEqual(previousOptions);
      expect(document?.repositorySync?.pending).toBeUndefined();
      expect(document?.repositorySync?.blobSha).toBe("stored-blob");
      expect(document?.repositorySync?.syncedAt).toBeUndefined();
      expect(document?.repositorySync?.writeFailure).toEqual({
        reason: message,
        at: expect.any(Date),
      });
      expect(reloadAccountOptions).not.toHaveBeenCalled();
    },
  );

  it("clears the refused commit once a commit is stored", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({
        writeFailure: {
          reason: "Repository rule violations found",
          at: new Date(),
        },
      }),
    );
    const { octokit } = createGithub();

    await save(octokit);

    const document = await storedDocument();
    expect(document?.repositorySync?.writeFailure).toBeUndefined();
    expect(document?.repositorySync?.commitSha).toBe("new-commit");
  });

  it("keeps pending when the commit fails for another reason: it may have happened", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit } = createGithub({
      commitError: { status: 502, message: "Bad Gateway" },
    });

    await expect(save(octokit)).rejects.toThrow("Bad Gateway");

    const stored = await storedDocument();
    expect(stored?.repositorySync?.pending?.blobSha).toBe(newBlobSha);
  });

  it("completes a pending write the file holds before saving", async () => {
    const pendingOptions: AccountOptions = {
      ...previousOptions,
      cleanTitle: "conventionalCommit",
    };
    const pendingChangedBy = { ...changedBy, login: "other-owner" };
    await stores.accountOptions.insertOne(
      syncedDocument({
        pending: {
          blobSha: "pending-blob",
          options: pendingOptions,
          changedBy: pendingChangedBy,
        },
      }),
    );
    const { octokit, createOrUpdateFileContents, listCommits } = createGithub({
      fileBlobSha: "pending-blob",
      commitError: { status: 409, message: "conflict" },
    });

    await expect(save(octokit)).rejects.toMatchObject({ status: 409 });

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({ sha: "pending-blob" }),
    );
    expect(listCommits).toHaveBeenCalledWith(
      expect.objectContaining({ sha: "main", path: "reviewflow.json" }),
    );
    const document = await storedDocument();
    expect(document?.options).toEqual(pendingOptions);
    expect(document?.changedBy).toEqual(pendingChangedBy);
    expect(document?.repositorySync).toMatchObject({
      blobSha: "pending-blob",
      commitSha: "file-commit",
      syncedAt: expect.any(Date),
    });
    expect(document?.repositorySync?.pending).toBeUndefined();
  });

  it("drops a pending write the file does not hold", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({
        pending: {
          blobSha: "pending-blob",
          options: { ...previousOptions, cleanTitle: false },
          changedBy,
        },
      }),
    );
    const { octokit, createOrUpdateFileContents } = createGithub();

    await save(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({ sha: "stored-blob" }),
    );
    const document = await storedDocument();
    expect(document?.options).toEqual(newOptions);
    expect(document?.repositorySync?.pending).toBeUndefined();
  });

  it("refuses the save while the file diverged", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({
        divergence: { reason: "pushed by a member", at: new Date() },
      }),
    );
    const { octokit, createOrUpdateFileContents } = createGithub();

    await expect(save(octokit)).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("pushed by a member"),
    });
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.options).toEqual(previousOptions);
  });

  it.each([
    [
      "transferred to another account",
      { owner: { id: 2, login: "other" } },
      "other/settings no longer belongs to the account",
    ],
    ["made public", { private: false }, "reviewflow/settings is public"],
    ["archived", { archived: true }, "reviewflow/settings is archived"],
    [
      "deleted or out of the installation",
      null,
      "reviewflow/settings no longer exists or reviewflow cannot access it",
    ],
    [
      "replaced by another repository of the same name",
      { id: 101 },
      "reviewflow/settings no longer exists or reviewflow cannot access it",
    ],
  ])(
    "disables the sync and refuses the save when the repository was %s",
    async (_case, repository, reason) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit, createOrUpdateFileContents } = createGithub({
        repository,
      });

      await expect(save(octokit)).rejects.toMatchObject({
        status: 409,
        message: `The repository sync was disabled: ${reason}`,
      });

      const document = await storedDocument();
      expect(document?.repositorySync?.disabled?.reason).toBe(reason);
      expect(document?.options).toEqual(previousOptions);
      expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    },
  );

  it("disables the sync when the stored repository moved to another account", async () => {
    await stores.repositories.partialUpdateByKey(repositoryId, {
      $set: { account: { id: 2, login: "other", type: "Organization" } },
    });
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, get } = createGithub();

    await expect(save(octokit)).rejects.toMatchObject({ status: 409 });

    expect(get).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.repositorySync?.disabled?.reason).toBe(
      "settings is no longer a repository of the account",
    );
  });
});

describe("enableRepositorySync", () => {
  const enable = (octokit: AccountOptionsOctokit, id = repositoryId) =>
    enableRepositorySync({
      mongoStores: stores,
      octokit,
      accountId,
      accountType: "Organization",
      repositoryId: id,
      changedBy,
    });

  it("creates the file with the stored options", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument(newOptions));
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: null,
    });

    await enable(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.not.objectContaining({ sha: expect.anything() }),
    );
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        content: Buffer.from(newContent).toString("base64"),
        branch: "main",
      }),
    );
    const stored = await storedDocument();
    expect(stored?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "new-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("overwrites an existing file and restarts a diverged or disabled sync", async () => {
    await stores.accountOptions.insertOne({
      ...syncedDocument({
        divergence: { reason: "invalid file", at: new Date() },
        disabled: { reason: "reviewflow/settings is public", at: new Date() },
      }),
      options: newOptions,
    });
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: "file-blob",
    });

    await enable(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({ sha: "file-blob" }),
    );
    const stored = await storedDocument();
    expect(stored?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "new-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("syncs without committing when the file already holds the stored options", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument(newOptions));
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: newBlobSha,
    });

    await enable(octokit);

    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "file-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("commits a README.md linking the docs when the repository has none", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument(newOptions));
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: newBlobSha,
      readme: false,
    });

    await enable(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "README.md",
        branch: "main",
        content: Buffer.from(
          renderSyncRepositoryReadme({
            accountLogin: "reviewflow",
            optionsUrl: accountOptionsUrl("Organization", "reviewflow"),
          }),
        ).toString("base64"),
      }),
    );
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.not.objectContaining({ sha: expect.anything() }),
    );
  });

  it("commits reviewflow.md beside a readme of the account's own", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument(newOptions));
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: newBlobSha,
      optionsReadme: false,
    });

    await enable(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({ path: "reviewflow.md" }),
    );
  });

  it("syncs even when the readme cannot be committed, keeping GitHub's reason on one line", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument(newOptions));
    const { octokit, getReadme } = createGithub({ fileBlobSha: newBlobSha });
    getReadme.mockRejectedValueOnce(
      Object.assign(
        new Error(
          "Repository rule violations found\n\nChanges must be made through a pull request.\n\n - https://docs.github.com/rest/repos/contents#create-or-update-file-contents",
        ),
        {
          status: 422,
          response: {
            data: {
              message:
                "Repository rule violations found\n\nChanges must be made through a pull request.\n\n",
            },
          },
        },
      ),
    );

    await enable(octokit);

    const stored = await storedDocument();
    expect(stored?.repositorySync?.commitSha).toBe("file-commit");
    expect(stored?.repositorySync?.readmeFailure).toEqual({
      reason:
        "Repository rule violations found: Changes must be made through a pull request",
      at: expect.any(Date),
    });
  });

  it("refuses a default branch a ruleset closes to the bot's commits, without syncing", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument());
    const { octokit, createOrUpdateFileContents, getRepoRuleset } =
      createGithub({
        fileBlobSha: null,
        branchRules: [
          { type: "deletion", ruleset_id: 1 },
          { type: "non_fast_forward", ruleset_id: 1 },
          { type: "pull_request", ruleset_id: 2 },
          { type: "required_signatures", ruleset_id: 2 },
        ],
        rulesets: {
          2: { name: "Protect main", current_user_can_bypass: "never" },
        },
      });

    await expect(enable(octokit)).rejects.toMatchObject({
      status: 400,
      message:
        'Cannot sync the options with this repository: the ruleset "Protect main" refuses commits pushed straight to main (pull_request): add the reviewflow app to its bypass list',
    });
    expect(getRepoRuleset).toHaveBeenCalledTimes(1);
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.repositorySync).toBeUndefined();
  });

  it("refuses a default branch closed by a ruleset the bot cannot read", async () => {
    const { octokit } = createGithub({
      branchRules: [{ type: "update", ruleset_id: 3 }],
    });

    await expect(enable(octokit)).rejects.toMatchObject({
      status: 400,
      message:
        "Cannot sync the options with this repository: the ruleset 3 refuses commits pushed straight to main (update): add the reviewflow app to its bypass list",
    });
  });

  it.each(["always", "exempt"])(
    "syncs when the bot bypasses the ruleset (%s)",
    async (bypass) => {
      const { octokit } = createGithub({
        fileBlobSha: null,
        branchRules: [{ type: "pull_request", ruleset_id: 2 }],
        rulesets: {
          2: { name: "Protect main", current_user_can_bypass: bypass },
        },
      });

      await enable(octokit);

      const stored = await storedDocument();
      expect(stored?.repositorySync?.commitSha).toBe("new-commit");
    },
  );

  it("stores the default options of an account without document", async () => {
    const { octokit } = createGithub({ fileBlobSha: null });

    await enable(octokit);

    const document = await storedDocument();
    expect(document?.options).toEqual(defaultAccountOptions);
    expect(document?.changedBy).toEqual(changedBy);
    expect(document?.repositorySync?.repository.id).toBe(repositoryId);
  });

  it("refuses a repository of another account", async () => {
    await stores.repositories.insertOne({
      _id: 200,
      account: { id: 2, login: "other", type: "Organization" },
      fullName: "other/settings",
      emoji: "",
      settings: { defaultBranch: "main" },
    });
    const { octokit, get } = createGithub();

    await expect(enable(octokit, 200)).rejects.toMatchObject({ status: 404 });
    await expect(enable(octokit, 300)).rejects.toMatchObject({ status: 404 });
    expect(get).not.toHaveBeenCalled();
  });

  it.each([
    ["public", { private: false }, "reviewflow/settings is public"],
    ["archived", { archived: true }, "reviewflow/settings is archived"],
    [
      "owned by another account on GitHub",
      { owner: { id: 2, login: "other" } },
      "other/settings no longer belongs to the account",
    ],
  ])("refuses a repository %s", async (_case, repository, reason) => {
    const { octokit, createOrUpdateFileContents } = createGithub({
      repository,
    });

    await expect(enable(octokit)).rejects.toMatchObject({
      status: 400,
      message: `Cannot sync the options with this repository: ${reason}`,
    });
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored).toBeUndefined();
  });

  it("refuses a protected branch with GitHub's reason, without syncing", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument());
    const { octokit } = createGithub({
      commitError: { status: 409, message: "Repository rule violations found" },
    });

    await expect(enable(octokit)).rejects.toMatchObject({
      status: 409,
      message:
        "GitHub refused to commit reviewflow/settings: Repository rule violations found",
    });
    const stored = await storedDocument();
    expect(stored?.repositorySync).toBeUndefined();
  });
});

describe("removeRepositorySync", () => {
  it("stops the sync and keeps the options", async () => {
    await stores.accountOptions.insertOne(syncedDocument());

    await removeRepositorySync(stores, accountId);

    const document = await storedDocument();
    expect(document?.repositorySync).toBeUndefined();
    expect(document?.options).toEqual(previousOptions);
  });

  it("does nothing for an account without document", async () => {
    await expect(removeRepositorySync(stores, accountId)).resolves.toBe(
      undefined,
    );
  });
});

describe("overwriteSyncRepository", () => {
  const overwrite = (octokit: AccountOptionsOctokit) =>
    overwriteSyncRepository({ mongoStores: stores, octokit, accountId });

  it("writes the stored options over the file at head and clears the divergence", async () => {
    await stores.accountOptions.insertOne({
      ...syncedDocument({
        divergence: { reason: "invalid file", at: new Date() },
      }),
      options: newOptions,
    });
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: "diverged-blob",
    });

    await overwrite(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        sha: "diverged-blob",
        content: Buffer.from(newContent).toString("base64"),
      }),
    );
    const document = await storedDocument();
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "new-commit",
      syncedAt: expect.any(Date),
    });
    expect(document?.options).toEqual(newOptions);
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it("clears the divergence without committing when the file at head holds the stored options", async () => {
    await stores.accountOptions.insertOne({
      ...syncedDocument({
        divergence: { reason: "pushed by a member", at: new Date() },
      }),
      options: newOptions,
    });
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: newBlobSha,
    });

    await overwrite(octokit);

    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: newBlobSha,
      commitSha: "stored-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("recreates a removed file", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({ divergence: { reason: "removed", at: new Date() } }),
    );
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: null,
    });

    await overwrite(octokit);

    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.not.objectContaining({ sha: expect.anything() }),
    );
    const stored = await storedDocument();
    expect(stored?.repositorySync?.divergence).toBeUndefined();
  });

  it("keeps the divergence when GitHub refuses the commit", async () => {
    const divergence = { reason: "invalid file", at: new Date() };
    await stores.accountOptions.insertOne(syncedDocument({ divergence }));
    const { octokit } = createGithub({
      fileBlobSha: "diverged-blob",
      commitError: { status: 409, message: "Repository rule violations found" },
    });

    await expect(overwrite(octokit)).rejects.toMatchObject({ status: 409 });
    const stored = await storedDocument();
    expect(stored?.repositorySync?.divergence).toEqual(divergence);
  });

  it("refuses when a directory has the file's path", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, createOrUpdateFileContents } = createGithub({
      fileBlobSha: "directory",
    });

    await expect(overwrite(octokit)).rejects.toMatchObject({
      status: 409,
      message: "reviewflow.json is not a file in reviewflow/settings",
    });
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it("refuses an account without sync", async () => {
    await stores.accountOptions.insertOne(unsyncedDocument());
    const { octokit } = createGithub();

    await expect(overwrite(octokit)).rejects.toMatchObject({
      status: 409,
      message: "The options are not synced with a repository",
    });
  });

  it("refuses a disabled sync", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({
        disabled: { reason: "reviewflow/settings is public", at: new Date() },
      }),
    );
    const { octokit, createOrUpdateFileContents } = createGithub();

    await expect(overwrite(octokit)).rejects.toMatchObject({ status: 409 });
    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
  });
});
