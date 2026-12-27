import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import {
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import { syncUser } from "../events/account-handlers/actions/syncUser.ts";
import type { OctokitRestCompat } from "../octokit.ts";
import { releaseStaleLogin, syncAccountLogin } from "./syncAccountLogin.ts";

let stores: TestMongoStores;

beforeAll(async () => {
  stores = await createTestMongoStores();
});

afterAll(async () => {
  await stores.dispose();
});

const embeddingCollections = [
  "repositories",
  "labels",
  "prs",
  "slackSentMessages",
  "notifications",
  "orgTeams",
  "orgMembers",
] as const;

beforeEach(async () => {
  await Promise.all([
    stores.orgs.deleteMany({}),
    stores.users.deleteMany({}),
    ...embeddingCollections.map((name) =>
      stores.db.collection(name).deleteMany({}),
    ),
  ]);
});

const storeOrg = (id: number, login: string) =>
  stores.orgs.upsertOne({ _id: id, login, installationId: id * 10 });

const storedOrgLogin = async (id: number): Promise<string | undefined> => {
  const org = await stores.orgs.findByKey(id);
  return org?.login;
};

const storedUserLogin = async (id: number): Promise<string | undefined> => {
  const user = await stores.users.findByKey(id);
  return user?.login;
};

const renamedOrg = { id: 1, login: "reviewflow-renamed", type: "Organization" };
const newOrgWithFreedLogin = {
  id: 2,
  login: "reviewflow",
  type: "Organization",
};

describe("releaseStaleLogin", () => {
  test("moves the stored account still holding the login to an impossible login", async () => {
    await storeOrg(1, "reviewflow");

    await releaseStaleLogin(stores.orgs, newOrgWithFreedLogin);
    await storeOrg(2, "reviewflow");

    expect(await storedOrgLogin(1)).toBe("reviewflow~stale-1");
    expect(await storedOrgLogin(2)).toBe("reviewflow");
  });

  test("leaves the account itself alone", async () => {
    await storeOrg(2, "reviewflow");

    await releaseStaleLogin(stores.orgs, newOrgWithFreedLogin);

    expect(await storedOrgLogin(2)).toBe("reviewflow");
  });
});

describe("syncAccountLogin", () => {
  test("stores the login of a renamed account", async () => {
    await storeOrg(1, "reviewflow");

    await syncAccountLogin(stores, renamedOrg);

    expect(await storedOrgLogin(1)).toBe("reviewflow-renamed");
  });

  test("takes its new login back from a stale holder", async () => {
    await storeOrg(1, "reviewflow");
    await storeOrg(3, "reviewflow-renamed");

    await syncAccountLogin(stores, renamedOrg);

    expect(await storedOrgLogin(1)).toBe("reviewflow-renamed");
    expect(await storedOrgLogin(3)).toBe("reviewflow-renamed~stale-3");
  });

  test("updates the users collection for a user account", async () => {
    await stores.users.insertOne({ _id: 5, login: "dev", type: "User" });

    await syncAccountLogin(stores, { id: 5, login: "dev2", type: "User" });

    expect(await storedUserLogin(5)).toBe("dev2");
  });
});

describe("syncAccountLogin embeds", () => {
  const reviewflow = { id: 1, login: "reviewflow", type: "Organization" };
  const other = { id: 9, login: "other", type: "Organization" };

  const insertAccountDocuments = async (
    account: typeof reviewflow,
    offset: number,
  ): Promise<void> => {
    const { db } = stores;
    const fullName = `${account.login}/app`;
    await Promise.all([
      db
        .collection("repositories")
        .insertOne({ _id: offset + 1, account, fullName } as never),
      db
        .collection("labels")
        .insertOne({ _id: offset + 2, account, name: "bug" } as never),
      db.collection("prs").insertMany([
        {
          _id: `own-${offset}`,
          account,
          repo: { id: offset + 1, name: "app" },
          pr: { number: 1 },
          headRepoFullName: fullName,
        },
        {
          _id: `fork-${offset}`,
          account,
          repo: { id: offset + 1, name: "app" },
          pr: { number: 2 },
          headRepoFullName: "someone/app",
        },
      ] as never[]),
      db
        .collection("slackSentMessages")
        .insertOne({ _id: `message-${offset}`, account } as never),
      db.collection("orgTeams").insertOne({
        _id: offset + 3,
        org: { id: account.id, login: account.login },
      } as never),
      db.collection("orgMembers").insertOne({
        _id: `${account.id}_7`,
        org: { id: account.id, login: account.login },
        user: { id: 7, login: "dev" },
      } as never),
    ]);
  };

  const findOne = (collection: string, id: number | string) =>
    stores.db.collection(collection).findOne({ _id: id as never });

  test("rewrites the login embedded by the documents of the renamed account only", async () => {
    await storeOrg(1, "reviewflow");
    await insertAccountDocuments(reviewflow, 100);
    await insertAccountDocuments(other, 900);

    await syncAccountLogin(stores, renamedOrg);

    expect(await findOne("repositories", 101)).toMatchObject({
      account: { id: 1, login: "reviewflow-renamed" },
      fullName: "reviewflow-renamed/app",
    });
    expect(await findOne("labels", 102)).toMatchObject({
      account: { login: "reviewflow-renamed" },
    });
    expect(await findOne("prs", "own-100")).toMatchObject({
      account: { login: "reviewflow-renamed" },
      headRepoFullName: "reviewflow-renamed/app",
    });
    expect(await findOne("prs", "fork-100")).toMatchObject({
      account: { login: "reviewflow-renamed" },
      headRepoFullName: "someone/app",
    });
    expect(await findOne("slackSentMessages", "message-100")).toMatchObject({
      account: { login: "reviewflow-renamed" },
    });
    expect(await findOne("orgTeams", 103)).toMatchObject({
      org: { login: "reviewflow-renamed" },
    });
    expect(await findOne("orgMembers", "1_7")).toMatchObject({
      org: { login: "reviewflow-renamed" },
      user: { login: "dev" },
    });

    expect(await findOne("repositories", 901)).toMatchObject({
      account: { login: "other" },
      fullName: "other/app",
    });
    expect(await findOne("prs", "own-900")).toMatchObject({
      account: { login: "other" },
      headRepoFullName: "other/app",
    });
    expect(await findOne("orgMembers", "9_7")).toMatchObject({
      org: { login: "other" },
    });
  });

  test("rewrites the member login of a renamed user account", async () => {
    await stores.users.insertOne({ _id: 7, login: "dev", type: "User" });
    await insertAccountDocuments(reviewflow, 100);

    await syncAccountLogin(stores, { id: 7, login: "dev2", type: "User" });

    expect(await findOne("orgMembers", "1_7")).toMatchObject({
      org: { login: "reviewflow" },
      user: { login: "dev2" },
    });
  });
});

describe("syncUser", () => {
  test("installs a user whose login a renamed user still holds in store", async () => {
    await stores.users.insertOne({ _id: 5, login: "dev", type: "User" });

    await syncUser(stores, {} as OctokitRestCompat, 50, {
      id: 6,
      login: "dev",
    });

    expect(await storedUserLogin(6)).toBe("dev");
    expect(await storedUserLogin(5)).toBe("dev~stale-5");
  });

  test("records a divergence when the options file changed without a push applied", async () => {
    await stores.accountOptions.deleteMany({});
    await stores.repositories.insertOne({
      _id: 100,
      account: { id: 6, login: "dev", type: "User" },
      fullName: "dev/settings",
      emoji: "",
      settings: { defaultBranch: "main" },
    });
    await stores.accountOptions.insertOne({
      _id: 6,
      accountType: "User",
      options: {
        ...defaultAccountOptions,
        autoAssignToCreator: true,
        cleanTitle: true,
        lintPullRequestTitleWithConventionalCommit: false,
        requiresReviewRequest: false,
        labels: defaultAccountLabels,
      },
      changedBy: { id: 6, login: "dev", at: new Date(), via: "webapp" },
      repositorySync: {
        repository: { id: 100, name: "settings" },
        blobSha: "stored-blob",
        commitSha: "stored-commit",
      },
    });
    const github = {
      repos: {
        get: vi.fn(() =>
          Promise.resolve({
            data: {
              id: 100,
              name: "settings",
              private: true,
              default_branch: "main",
              owner: { id: 6, login: "dev" },
            },
          }),
        ),
        getContent: vi.fn(() =>
          Promise.resolve({ data: { type: "file", sha: "other-blob" } }),
        ),
        listCommits: vi.fn(() =>
          Promise.resolve({ data: [{ sha: "file-commit" }] }),
        ),
      },
    } as unknown as OctokitRestCompat;

    await syncUser(stores, github, 50, { id: 6, login: "dev" });

    const document = await stores.accountOptions.findByKey(6);
    expect(document?.repositorySync?.divergence).toMatchObject({
      commitSha: "file-commit",
    });
    await stores.accountOptions.deleteMany({});
  });
});
