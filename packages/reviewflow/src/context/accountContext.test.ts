import { describe, expect, test, vi } from "vitest";
import { defaultConfig } from "@reviewflow/core";
import type { AppContext } from "./AppContext.ts";
import {
  getExistingAccountContext,
  obtainAccountContext,
} from "./accountContext.ts";

const findOrg = vi.fn((id: number) =>
  Promise.resolve({ _id: id, login: "org", installationId: 1 }),
);

const updateOrg = vi.fn((_id: number, _update: unknown) => Promise.resolve());

const appContext = {
  mongoStores: {
    orgs: {
      findByKey: findOrg,
      findOne: () => Promise.resolve(undefined),
      partialUpdateByKey: updateOrg,
    },
    orgMembers: { findAll: () => Promise.resolve([]) },
  },
} as unknown as AppContext;

const context = {
  payload: {},
  log: { info: vi.fn() },
} as any;

const obtain = (id: number, login: string) =>
  obtainAccountContext(appContext, context, defaultConfig, {
    id,
    login,
    type: "Organization",
  });

describe("obtainAccountContext", () => {
  test("does not reuse the context of another account that held the same login", async () => {
    const previousOwner = await obtain(1001, "freed-login");
    const newOwner = await obtain(1002, "freed-login");

    expect(newOwner).not.toBe(previousOwner);
    expect(newOwner.accountEmbed).toEqual({
      id: 1002,
      login: "freed-login",
      type: "Organization",
    });
    expect(previousOwner.accountEmbed.id).toBe(1001);
  });

  test("keeps the context of a renamed account and updates its login", async () => {
    const beforeRename = await obtain(2001, "old-login");
    const afterRename = await obtain(2001, "new-login");

    expect(afterRename).toBe(beforeRename);
    expect(afterRename.accountEmbed.login).toBe("new-login");
    expect(updateOrg).toHaveBeenLastCalledWith(2001, {
      $set: { login: "new-login" },
    });
  });

  test("retries after a failed init instead of caching the rejection", async () => {
    findOrg.mockRejectedValueOnce(new Error("mongo"));

    await expect(obtain(3001, "flaky")).rejects.toThrow("mongo");
    await expect(obtain(3001, "flaky")).resolves.toMatchObject({
      accountEmbed: { id: 3001 },
    });
  });
});

describe("getExistingAccountContext", () => {
  test("looks the context up by account id, whatever the login", async () => {
    const accountContext = await obtain(4001, "stored-login");

    await expect(
      getExistingAccountContext({ id: 4001, login: "other-login" }),
    ).resolves.toBe(accountContext);
    expect(
      getExistingAccountContext({ id: 4002, login: "stored-login" }),
    ).toBeNull();
  });
});
