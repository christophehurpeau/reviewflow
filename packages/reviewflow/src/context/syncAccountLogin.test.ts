import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
} from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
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

beforeEach(async () => {
  await Promise.all([stores.orgs.deleteMany({}), stores.users.deleteMany({})]);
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

const renamedOrg = { id: 1, login: "acme-renamed", type: "Organization" };
const newOrgWithFreedLogin = { id: 2, login: "acme", type: "Organization" };

describe("releaseStaleLogin", () => {
  test("moves the stored account still holding the login to an impossible login", async () => {
    await storeOrg(1, "acme");

    await releaseStaleLogin(stores.orgs, newOrgWithFreedLogin);
    await storeOrg(2, "acme");

    expect(await storedOrgLogin(1)).toBe("acme~stale-1");
    expect(await storedOrgLogin(2)).toBe("acme");
  });

  test("leaves the account itself alone", async () => {
    await storeOrg(2, "acme");

    await releaseStaleLogin(stores.orgs, newOrgWithFreedLogin);

    expect(await storedOrgLogin(2)).toBe("acme");
  });
});

describe("syncAccountLogin", () => {
  test("stores the login of a renamed account", async () => {
    await storeOrg(1, "acme");

    await syncAccountLogin(stores, renamedOrg);

    expect(await storedOrgLogin(1)).toBe("acme-renamed");
  });

  test("takes its new login back from a stale holder", async () => {
    await storeOrg(1, "acme");
    await storeOrg(3, "acme-renamed");

    await syncAccountLogin(stores, renamedOrg);

    expect(await storedOrgLogin(1)).toBe("acme-renamed");
    expect(await storedOrgLogin(3)).toBe("acme-renamed~stale-3");
  });

  test("updates the users collection for a user account", async () => {
    await stores.users.insertOne({ _id: 5, login: "dev", type: "User" });

    await syncAccountLogin(stores, { id: 5, login: "dev2", type: "User" });

    expect(await storedUserLogin(5)).toBe("dev2");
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
});
