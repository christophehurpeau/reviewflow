import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { AccountOptionsDocument, AccountType } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import type { AccountOptions } from "@reviewflow/modules";
import {
  defaultAccountLabels,
  defaultAccountOptions,
  serializeAccountOptionsFile,
} from "@reviewflow/modules";
import { accountOptionsSchemaUrl } from "../webappUrl.ts";
import { computeGitBlobSha } from "./gitBlobSha.ts";
import type {
  PushSender,
  SyncRepositoryPushEvent,
} from "./syncRepositoryPush.ts";
import type { SyncRepositoryPushOctokit } from "./syncRepositoryPushGithub.ts";

vi.mock("../context/accountContexts.ts", () => ({
  reloadAccountOptions: vi.fn(() => Promise.resolve()),
}));

// the test setup loads the app, which already evaluated the real account
// context: only fresh copies import the mock
vi.resetModules();
const { reloadAccountOptions } = await import("../context/accountContexts.ts");
const { createTestMongoStores } = await import("@reviewflow/core/tests");
const { disableSyncsWithRepository, handleSyncRepositoryPush } =
  await import("./syncRepositoryPush.ts");

const accountId = 1;
const repositoryId = 100;
const aquastatsId = 200;
const devsTeamId = 9;
const renovateId = 29_139_614;

const owner: PushSender = { id: 7, login: "owner", type: "User" };
const member: PushSender = { id: 8, login: "member", type: "User" };
const thisBot: PushSender = {
  id: 3,
  login: "reviewflow-dev[bot]",
  type: "Bot",
};

const storedOptions: AccountOptions = {
  ...defaultAccountOptions,
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: false,
  requiresReviewRequest: false,
  labels: defaultAccountLabels,
};

const pushedOptions: AccountOptions = {
  ...defaultAccountOptions,
  autoAssignToCreator: false,
  cleanTitle: "conventionalCommit",
  lintPullRequestTitleWithConventionalCommit: [
    { id: aquastatsId, name: "aquastats" },
  ],
  requiresReviewRequest: true,
  approveOnLabel: [
    {
      labelNames: ["risk: low"],
      repositories: [{ id: aquastatsId, name: "aquastats" }],
      commitAuthorsTeams: [{ id: devsTeamId, name: "devs" }],
    },
  ],
  autoApproveLabel: { authors: [{ id: renovateId, login: "renovate[bot]" }] },
  labels: defaultAccountLabels,
};
const pushedContent = serializeAccountOptionsFile(
  pushedOptions,
  accountOptionsSchemaUrl(),
);
const pushedBlobSha = computeGitBlobSha(pushedContent);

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
    stores.db.collection("orgTeams").deleteMany({}),
  ]);
  const account = {
    id: accountId,
    login: "reviewflow",
    type: "Organization" as const,
  };
  await stores.repositories.insertOne({
    _id: repositoryId,
    account,
    fullName: "reviewflow/settings",
    emoji: "",
    settings: { defaultBranch: "main" },
  });
  await stores.repositories.insertOne({
    _id: aquastatsId,
    account,
    fullName: "reviewflow/aquastats",
    emoji: "",
    settings: { defaultBranch: "main" },
  });
  await stores.orgTeams.insertOne({
    _id: devsTeamId,
    org: { id: accountId, login: "reviewflow" },
    name: "devs",
    slug: "devs",
    description: null,
  });
});

const syncedDocument = (
  repositorySync: Partial<
    NonNullable<AccountOptionsDocument["repositorySync"]>
  > = {},
  accountType: AccountType = "Organization",
) => ({
  _id: accountId,
  accountType,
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

const fileData = (content: string) => ({
  type: "file",
  sha: computeGitBlobSha(content),
  encoding: "base64",
  content: Buffer.from(content).toString("base64"),
});

interface FakeGithubOptions {
  /** the file at each ref, `null`: no file; refs not listed have none */
  files?: Record<string, string | null>;
  changedFiles?: string[];
  headSha?: string;
  role?: "admin" | "member" | null;
  /** the accounts GitHub knows, by login */
  logins?: Record<string, number>;
  /** the last auto-merge event of the pull request merged as `after` */
  mergedPullRequestLastEvent?: string | null;
}

const createGithub = ({
  files = { before: "{}", after: pushedContent, main: pushedContent },
  changedFiles = ["reviewflow.json"],
  headSha = "after",
  role = "admin",
  logins = { "renovate[bot]": renovateId },
  mergedPullRequestLastEvent,
}: FakeGithubOptions = {}) => {
  const getContent = vi.fn(({ ref }: { ref: string }) => {
    const content = files[ref];
    return content == null
      ? Promise.reject(notFound())
      : Promise.resolve({ data: fileData(content) });
  });
  const compareCommitsWithBasehead = vi.fn(() =>
    Promise.resolve({
      data: { files: changedFiles.map((filename) => ({ filename })) },
    }),
  );
  const createOrUpdateFileContents = vi.fn(({ content }: { content: string }) =>
    Promise.resolve({
      data: {
        content: {
          sha: computeGitBlobSha(Buffer.from(content, "base64").toString()),
        },
        commit: { sha: "ids-commit" },
      },
    }),
  );
  const listCommits = vi.fn(() =>
    Promise.resolve({ data: [{ sha: "file-commit" }] }),
  );
  const getMembershipForUser = vi.fn(({ username }: { username: string }) =>
    role === null
      ? Promise.reject(notFound())
      : Promise.resolve({
          data: {
            state: "active",
            role,
            user: { id: username === owner.login ? owner.id : member.id },
          },
        }),
  );
  const getByUsername = vi.fn(({ username }: { username: string }) => {
    const id = logins[username];
    return id === undefined
      ? Promise.reject(notFound())
      : Promise.resolve({ data: { id, login: username } });
  });
  const request = vi.fn(
    (route: string, { account_id }: { account_id: number }) => {
      const login = Object.keys(logins).find(
        (key) => logins[key] === account_id,
      );
      return login === undefined
        ? Promise.reject(notFound())
        : Promise.resolve({ data: { id: account_id, login } });
    },
  );
  const getRef = vi.fn(() =>
    Promise.resolve({ data: { object: { sha: headSha } } }),
  );
  const graphql = vi.fn(() =>
    Promise.resolve({
      repository: {
        object: {
          associatedPullRequests: {
            nodes:
              mergedPullRequestLastEvent === undefined
                ? []
                : [
                    {
                      number: 12,
                      mergeCommit: { oid: "after" },
                      timelineItems: {
                        nodes:
                          mergedPullRequestLastEvent === null
                            ? []
                            : [{ __typename: mergedPullRequestLastEvent }],
                      },
                    },
                  ],
          },
        },
      },
    }),
  );
  const octokit = {
    request,
    graphql,
    rest: {
      repos: {
        get: vi.fn(),
        getContent,
        createOrUpdateFileContents,
        listCommits,
        compareCommitsWithBasehead,
      },
      git: { getRef },
      orgs: { getMembershipForUser },
      users: { getByUsername },
    },
  } as unknown as SyncRepositoryPushOctokit;
  return {
    octokit,
    getContent,
    compareCommitsWithBasehead,
    createOrUpdateFileContents,
    getMembershipForUser,
    getRef,
    request,
  };
};

const createPush = (
  overrides: Partial<SyncRepositoryPushEvent> = {},
  repository: Partial<SyncRepositoryPushEvent["repository"]> = {},
): SyncRepositoryPushEvent => ({
  ref: "refs/heads/main",
  before: "before",
  after: "after",
  forced: false,
  sender: owner,
  pusher: { name: (overrides.sender ?? owner).login },
  ...overrides,
  repository: {
    id: repositoryId,
    name: "settings",
    full_name: "reviewflow/settings",
    private: true,
    default_branch: "main",
    owner: { id: accountId, login: "reviewflow" },
    ...repository,
  },
});

const log = { warn: vi.fn() };

const receivePush = (
  octokit: SyncRepositoryPushOctokit,
  push: SyncRepositoryPushEvent = createPush(),
) => handleSyncRepositoryPush({ mongoStores: stores, octokit, push, log });

const expectOptionsKept = async () => {
  const document = await storedDocument();
  expect(document?.options).toEqual(storedOptions);
  expect(document?.repositorySync?.blobSha).toBe("stored-blob");
  expect(reloadAccountOptions).not.toHaveBeenCalled();
};

const expectDivergence = async (reason: string) => {
  const document = await storedDocument();
  expect(document?.repositorySync?.divergence).toEqual({
    reason,
    commitSha: "after",
    at: expect.any(Date),
  });
};

describe("handleSyncRepositoryPush", () => {
  it("applies the file an owner of the org pushed", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({
        divergence: { reason: "earlier", at: new Date(), commitSha: "old" },
      }),
    );
    const { octokit, getMembershipForUser, compareCommitsWithBasehead } =
      createGithub();

    await receivePush(octokit);

    expect(compareCommitsWithBasehead).toHaveBeenCalledWith({
      owner: "reviewflow",
      repo: "settings",
      basehead: "before...after",
    });
    expect(getMembershipForUser).toHaveBeenCalledWith({
      org: "reviewflow",
      username: "owner",
    });
    const document = await storedDocument();
    expect(document?.options).toEqual(pushedOptions);
    expect(document?.changedBy).toEqual({
      id: owner.id,
      login: owner.login,
      at: expect.any(Date),
      via: "repository",
    });
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: pushedBlobSha,
      commitSha: "after",
      syncedAt: expect.any(Date),
    });
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it("applies the file a personal account pushed to its own repository", async () => {
    await stores.accountOptions.insertOne(syncedDocument({}, "User"));
    const userOptions: AccountOptions = { ...storedOptions, cleanTitle: false };
    const content = serializeAccountOptionsFile(
      userOptions,
      accountOptionsSchemaUrl(),
    );
    const { octokit, getMembershipForUser } = createGithub({
      files: { after: content, main: content },
    });

    await receivePush(
      octokit,
      createPush({
        sender: { id: accountId, login: "reviewflow", type: "User" },
      }),
    );

    expect(getMembershipForUser).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.options).toEqual(userOptions);
  });

  it("records a divergence when another account pushes to a personal account's repository", async () => {
    await stores.accountOptions.insertOne(syncedDocument({}, "User"));
    const { octokit } = createGithub();

    await receivePush(octokit, createPush({ sender: member }));

    await expectDivergence(
      "member pushed reviewflow.json without being an owner of reviewflow",
    );
    await expectOptionsKept();
  });

  it.each([
    ["a member", "member" as const],
    ["not a member", null],
  ])(
    "records a divergence and keeps the options when the pusher is %s of the org",
    async (_, role) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({ role });

      await receivePush(octokit, createPush({ sender: member }));

      await expectDivergence(
        "member pushed reviewflow.json without being an owner of reviewflow",
      );
      await expectOptionsKept();
    },
  );

  it("does not take an owner's role for an account that took its login", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit } = createGithub();

    await receivePush(
      octokit,
      createPush({ sender: { id: 99, login: "owner", type: "User" } }),
    );

    await expectDivergence(
      "owner pushed reviewflow.json without being an owner of reviewflow",
    );
    await expectOptionsKept();
  });

  it("does nothing for a write of this bot already stored", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({ blobSha: pushedBlobSha }),
    );
    const { octokit } = createGithub();

    await receivePush(octokit, createPush({ sender: thisBot }));

    const document = await storedDocument();
    expect(document?.options).toEqual(storedOptions);
    expect(document?.repositorySync?.divergence).toBeUndefined();
  });

  it("records a divergence for a pull request this bot merged", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit } = createGithub({ role: null });

    await receivePush(octokit, createPush({ sender: thisBot }));

    await expectDivergence(
      "reviewflow-dev[bot] pushed reviewflow.json without being an owner of reviewflow",
    );
    await expectOptionsKept();
  });

  it("records a divergence for a push made with an owner's deploy key", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit } = createGithub();

    await receivePush(octokit, createPush({ pusher: { name: "deploy key" } }));

    await expectDivergence(
      "reviewflow.json was pushed by deploy key, not by owner",
    );
    await expectOptionsKept();
  });

  it("records a divergence for a pull request an owner's auto-merge merged", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit } = createGithub({
      mergedPullRequestLastEvent: "AutoSquashEnabledEvent",
    });

    await receivePush(octokit);

    await expectDivergence(
      "reviewflow.json was changed by #12, merged by auto-merge",
    );
    await expectOptionsKept();
  });

  it.each([
    ["without auto-merge", null],
    ["after disabling auto-merge", "AutoMergeDisabledEvent"],
  ])(
    "applies the file of a pull request an owner merged %s",
    async (_, mergedPullRequestLastEvent) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({ mergedPullRequestLastEvent });

      await receivePush(octokit);

      const document = await storedDocument();
      expect(document?.options).toEqual(pushedOptions);
    },
  );

  it("does nothing when the file holds the stored blob", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({ blobSha: pushedBlobSha }),
    );
    const { octokit, getMembershipForUser } = createGithub();

    await receivePush(octokit, createPush({ sender: member }));

    expect(getMembershipForUser).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.options).toEqual(storedOptions);
    expect(document?.repositorySync?.divergence).toBeUndefined();
    expect(document?.repositorySync?.syncedAt).toBeUndefined();
  });

  it("completes the pending write the pushed file holds", async () => {
    const pendingChangedBy = {
      id: 7,
      login: "owner",
      at: new Date("2026-12-02T00:00:00Z"),
      via: "webapp" as const,
    };
    await stores.accountOptions.insertOne(
      syncedDocument({
        pending: {
          blobSha: pushedBlobSha,
          options: pushedOptions,
          changedBy: pendingChangedBy,
        },
      }),
    );
    const { octokit } = createGithub();

    await receivePush(octokit, createPush({ sender: thisBot }));

    const document = await storedDocument();
    expect(document?.options).toEqual(pushedOptions);
    expect(document?.changedBy).toEqual(pendingChangedBy);
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: pushedBlobSha,
      commitSha: "file-commit",
      syncedAt: expect.any(Date),
    });
  });

  it("records a divergence for a push received after a later one", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const later = serializeAccountOptionsFile(
      {
        ...storedOptions,
        requiresReviewRequest: true,
      },
      accountOptionsSchemaUrl(),
    );
    const { octokit, getMembershipForUser } = createGithub({
      headSha: "later",
      files: { after: pushedContent, main: later },
    });

    await receivePush(octokit);

    expect(getMembershipForUser).not.toHaveBeenCalled();
    await expectDivergence(
      "after is no longer the head of main: its push was received after a later one",
    );
    await expectOptionsKept();
  });

  it("records no divergence for a stale push when the later file was already applied", async () => {
    const later = serializeAccountOptionsFile(
      {
        ...storedOptions,
        requiresReviewRequest: true,
      },
      accountOptionsSchemaUrl(),
    );
    await stores.accountOptions.insertOne(
      syncedDocument({ blobSha: computeGitBlobSha(later) }),
    );
    const { octokit } = createGithub({
      headSha: "later",
      files: { after: pushedContent, main: later },
    });

    await receivePush(octokit);

    const document = await storedDocument();
    expect(document?.repositorySync?.divergence).toBeUndefined();
    expect(document?.options).toEqual(storedOptions);
  });

  it.each([
    ["removed", null, "reviewflow.json was removed"],
    ["not JSON", "{", "reviewflow.json is invalid: the file is not valid JSON"],
    [
      "holding an unknown key",
      JSON.stringify({ autoMerge: true }),
      "reviewflow.json is invalid: `autoMerge` is not an option",
    ],
    [
      "naming an unknown repository",
      JSON.stringify({
        lintPullRequestTitleWithConventionalCommit: [{ name: "unknown" }],
      }),
      "reviewflow.json is invalid: no repository is named `unknown`",
    ],
    [
      "referencing a repository of another account",
      JSON.stringify({
        lintPullRequestTitleWithConventionalCommit: [
          { id: 404, name: "elsewhere" },
        ],
      }),
      "reviewflow.json is invalid: repository 404 (`elsewhere`) is not one of the account",
    ],
    [
      "naming a login GitHub does not know",
      JSON.stringify({ autoApproveLabel: { authors: [{ login: "ghost" }] } }),
      "reviewflow.json is invalid: no account has the login `ghost`",
    ],
    [
      "referencing an account id GitHub does not know",
      JSON.stringify({
        autoApproveLabel: { authors: [{ id: 404, login: "renovate[bot]" }] },
      }),
      "reviewflow.json is invalid: no account has the id 404 (`renovate[bot]`)",
    ],
    [
      "naming the public holidays of an unknown country",
      JSON.stringify({ publicHolidays: "ZZ" }),
      "reviewflow.json is invalid: no country or region has the code `ZZ`",
    ],
  ])(
    "records a divergence with the commit and keeps the options for a file %s",
    async (_, content, reason) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({
        files: { after: content, main: content },
      });

      await receivePush(octokit);

      await expectDivergence(reason);
      await expectOptionsKept();
    },
  );

  it.each([
    [
      "one archived repository, by name",
      {
        lintPullRequestTitleWithConventionalCommit: [{ name: "Legacy" }],
      },
      "reviewflow.json is invalid: repository `legacy` is archived",
    ],
    [
      "archived repositories, by name and by id",
      {
        lintPullRequestTitleWithConventionalCommit: [
          { name: "legacy" },
          { id: aquastatsId, name: "aquastats" },
        ],
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [
              { id: 301, name: "old" },
              { id: 300, name: "legacy" },
            ],
          },
        ],
      },
      "reviewflow.json is invalid: repositories `legacy`, `old` are archived",
    ],
  ])(
    "records a divergence naming %s and keeps the options",
    async (_, file, reason) => {
      const account = {
        id: accountId,
        login: "reviewflow",
        type: "Organization" as const,
      };
      for (const [id, name] of [
        [300, "legacy"],
        [301, "old"],
      ] as const) {
        await stores.repositories.insertOne({
          _id: id,
          account,
          fullName: `reviewflow/${name}`,
          emoji: "",
          settings: { defaultBranch: "main" },
          archived: true,
        });
      }
      await stores.accountOptions.insertOne(syncedDocument());
      const content = JSON.stringify(file);
      const { octokit, createOrUpdateFileContents } = createGithub({
        files: { after: content, main: content },
      });

      await receivePush(octokit);

      await expectDivergence(reason);
      await expectOptionsKept();
      expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    },
  );

  it("resolves the entries written by name, then writes their ids back", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const content = JSON.stringify({
      lintPullRequestTitleWithConventionalCommit: [{ name: "AquaStats" }],
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          repositories: [{ id: aquastatsId, name: "old-name" }],
          commitAuthorsTeams: [{ name: "devs" }],
        },
      ],
      autoApproveLabel: { authors: [{ login: "renovate[bot]" }] },
    });
    const { octokit, createOrUpdateFileContents } = createGithub({
      files: { after: content, main: content },
      logins: { "renovate[bot]": renovateId },
    });

    await receivePush(octokit);

    const resolved: AccountOptions = {
      ...defaultAccountOptions,
      autoAssignToCreator: true,
      cleanTitle: true,
      lintPullRequestTitleWithConventionalCommit: [
        { id: aquastatsId, name: "aquastats" },
      ],
      requiresReviewRequest: false,
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          repositories: [{ id: aquastatsId, name: "aquastats" }],
          commitAuthorsTeams: [{ id: devsTeamId, name: "devs" }],
        },
      ],
      autoApproveLabel: {
        authors: [{ id: renovateId, login: "renovate[bot]" }],
      },
      labels: defaultAccountLabels,
    };
    const resolvedContent = serializeAccountOptionsFile(
      resolved,
      accountOptionsSchemaUrl(),
    );
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        content: Buffer.from(resolvedContent).toString("base64"),
        sha: computeGitBlobSha(content),
        branch: "main",
      }),
    );
    const document = await storedDocument();
    expect(document?.options).toEqual(resolved);
    expect(document?.changedBy.via).toBe("repository");
    expect(document?.repositorySync).toEqual({
      repository: { id: repositoryId, name: "settings" },
      blobSha: computeGitBlobSha(resolvedContent),
      commitSha: "ids-commit",
      syncedAt: expect.any(Date),
    });
    expect(reloadAccountOptions).toHaveBeenCalledWith(accountId);
  });

  it("replaces a login written with an id by GitHub's, then writes it back", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const content = JSON.stringify({
      autoApproveLabel: { authors: [{ id: renovateId, login: "owner" }] },
    });
    const { octokit, request, createOrUpdateFileContents } = createGithub({
      files: { after: content, main: content },
    });

    await receivePush(octokit);

    expect(request).toHaveBeenCalledWith("GET /user/{account_id}", {
      account_id: renovateId,
    });
    const resolved: AccountOptions = {
      ...storedOptions,
      autoApproveLabel: {
        authors: [{ id: renovateId, login: "renovate[bot]" }],
      },
    };
    const resolvedContent = serializeAccountOptionsFile(
      resolved,
      accountOptionsSchemaUrl(),
    );
    expect(createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        content: Buffer.from(resolvedContent).toString("base64"),
        sha: computeGitBlobSha(content),
      }),
    );
    const document = await storedDocument();
    expect(document?.options).toEqual(resolved);
    expect(document?.repositorySync?.blobSha).toBe(
      computeGitBlobSha(resolvedContent),
    );
  });

  it("does not write back a file whose authors hold GitHub's logins", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, createOrUpdateFileContents } = createGithub();

    await receivePush(octokit);

    expect(createOrUpdateFileContents).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.options).toEqual(pushedOptions);
  });

  it("keeps the applied options when GitHub refuses the ids written back", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const content = JSON.stringify({
      lintPullRequestTitleWithConventionalCommit: [{ name: "aquastats" }],
    });
    const { octokit, createOrUpdateFileContents } = createGithub({
      files: { after: content, main: content },
    });
    createOrUpdateFileContents.mockRejectedValueOnce(
      Object.assign(new Error("Repository rule violations found"), {
        status: 422,
      }),
    );

    await receivePush(octokit);

    const document = await storedDocument();
    expect(
      document?.options.lintPullRequestTitleWithConventionalCommit,
    ).toEqual([{ id: aquastatsId, name: "aquastats" }]);
    expect(document?.repositorySync?.blobSha).toBe(computeGitBlobSha(content));
    expect(document?.repositorySync?.pending).toBeUndefined();
    expect(log.warn).toHaveBeenCalled();
  });

  it("does nothing for a push that does not touch the file", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, getContent } = createGithub({
      changedFiles: ["README.md"],
    });

    await receivePush(octokit);

    expect(getContent).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.repositorySync?.divergence).toBeUndefined();
    await expectOptionsKept();
  });

  it("reads the file of a force push without comparing", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, compareCommitsWithBasehead } = createGithub();

    await receivePush(octokit, createPush({ forced: true }));

    expect(compareCommitsWithBasehead).not.toHaveBeenCalled();
    const stored = await storedDocument();
    expect(stored?.options).toEqual(pushedOptions);
  });

  it.each([
    [
      "force push",
      { forced: true },
      { before: pushedContent, after: pushedContent },
      ["reviewflow.json"],
    ],
    [
      "push of too many files to list",
      {},
      { before: pushedContent, after: pushedContent },
      Array.from({ length: 300 }, (_, index) => `file-${index}`),
    ],
    [
      "force push whose previous head cannot be read",
      { forced: true },
      { after: pushedContent },
      ["reviewflow.json"],
    ],
    [
      "push creating the branch",
      { before: "0".repeat(40) },
      { after: pushedContent },
      ["reviewflow.json"],
    ],
  ])(
    "does not apply a file an owner's %s may only carry",
    async (_, overrides, files, changedFiles) => {
      await stores.accountOptions.insertOne(syncedDocument());
      const { octokit } = createGithub({ files, changedFiles });

      await receivePush(octokit, createPush(overrides));

      await expectDivergence(
        "reviewflow.json may have been changed before the push of owner",
      );
      await expectOptionsKept();
    },
  );

  it("ignores a push to another branch", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, compareCommitsWithBasehead } = createGithub();

    await receivePush(octokit, createPush({ ref: "refs/heads/feature" }));

    expect(compareCommitsWithBasehead).not.toHaveBeenCalled();
    await expectOptionsKept();
  });

  it("ignores a disabled sync", async () => {
    await stores.accountOptions.insertOne(
      syncedDocument({ disabled: { reason: "off", at: new Date() } }),
    );
    const { octokit, compareCommitsWithBasehead } = createGithub();

    await receivePush(octokit);

    expect(compareCommitsWithBasehead).not.toHaveBeenCalled();
    await expectOptionsKept();
  });

  it.each([
    [
      "owned by another account",
      { owner: { id: 2, login: "other" }, full_name: "other/settings" },
      "other/settings no longer belongs to the account",
    ],
    ["public", { private: false }, "reviewflow/settings is public"],
  ])("disables the sync of a repository %s", async (_, repository, reason) => {
    await stores.accountOptions.insertOne(syncedDocument());
    const { octokit, compareCommitsWithBasehead } = createGithub();

    await receivePush(octokit, createPush({}, repository));

    expect(compareCommitsWithBasehead).not.toHaveBeenCalled();
    const document = await storedDocument();
    expect(document?.repositorySync?.disabled).toEqual({
      reason,
      at: expect.any(Date),
    });
    await expectOptionsKept();
  });
});

describe("disableSyncsWithRepository", () => {
  it("disables the syncs with the repository but the kept account's", async () => {
    await stores.accountOptions.insertOne(syncedDocument());
    await stores.accountOptions.insertOne({
      ...syncedDocument(),
      _id: 2,
    });

    await disableSyncsWithRepository(stores, {
      repositoryId,
      reason: "reviewflow/settings was transferred to another account",
      keptAccountId: 2,
    });

    const stored = await storedDocument();
    expect(stored?.repositorySync?.disabled).toEqual({
      reason: "reviewflow/settings was transferred to another account",
      at: expect.any(Date),
    });
    const kept = await stores.accountOptions.findByKey(2);
    expect(kept?.repositorySync?.disabled).toBeUndefined();
  });

  it("keeps the reason of a sync already disabled", async () => {
    const disabled = { reason: "earlier", at: new Date("2026-12-01") };
    await stores.accountOptions.insertOne(syncedDocument({ disabled }));

    await disableSyncsWithRepository(stores, {
      repositoryId,
      reason: "reviewflow/settings was made public",
    });

    const stored = await storedDocument();
    expect(stored?.repositorySync?.disabled).toEqual(disabled);
  });
});
