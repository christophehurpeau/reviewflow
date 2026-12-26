import { beforeEach, describe, expect, test, vi } from "vitest";
import type { AccountInfo } from "@reviewflow/core";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AppContext } from "./AppContext.ts";
import {
  deleteRepoContext,
  obtainRepoContext,
  syncRepoContextLabels,
} from "./repoContext.ts";
import { voidTeamSlack } from "./slack/voidTeamSlack.ts";

vi.mock("./slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

const repositoryId = 3001;
const previousOwner: AccountInfo = {
  id: 3101,
  login: "previous-owner",
  type: "Organization",
};
const newOwner: AccountInfo = {
  id: 3102,
  login: "new-owner",
  type: "Organization",
};

const updateRepository = vi.fn((_id: number, _update: unknown) =>
  Promise.resolve(),
);
const findPrs = vi.fn((_query: unknown) => Promise.resolve([]));

const accountLogins = new Map([
  [previousOwner.id, previousOwner.login],
  [newOwner.id, newOwner.login],
]);

const appContext = {
  mongoStores: {
    orgs: {
      findByKey: (id: number) =>
        Promise.resolve({
          _id: id,
          login: accountLogins.get(id),
          installationId: 1,
        }),
    },
    orgMembers: { findAll: () => Promise.resolve([]) },
    accountOptions: {
      findByKey: () =>
        Promise.resolve({
          options: {
            ...defaultAccountOptions,
            labels: { roles: {}, extra: [], toRemove: [] },
          },
        }),
    },
    repositories: {
      findByKey: () =>
        Promise.resolve({
          _id: repositoryId,
          account: previousOwner,
          fullName: "previous-owner/repo",
          settings: {
            defaultBranchProtectionRules: {},
            lastUpdated: new Date(2099, 0, 1),
          },
        }),
      partialUpdateByKey: updateRepository,
    },
    labels: {
      findAll: () => Promise.resolve([]),
      upsertOne: () => Promise.resolve(),
      deleteMany: () => Promise.resolve(),
      partialUpdateMany: () => Promise.resolve(),
    },
    prs: { findAll: findPrs, partialUpdateMany: () => Promise.resolve() },
    notifications: { partialUpdateMany: () => Promise.resolve() },
  },
} as unknown as AppContext;

let nextLabelId = 1;
const octokit = {
  paginate: () => Promise.resolve([]),
  rest: {
    issues: {
      listLabelsForRepo: () => Promise.resolve({ data: [] }),
      createLabel: (label: object) =>
        Promise.resolve({ data: { ...label, id: nextLabelId++ } }),
    },
  },
};

const createEvent = (owner: AccountInfo) =>
  ({
    payload: {
      repository: {
        id: repositoryId,
        name: "repo",
        full_name: `${owner.login}/repo`,
        owner,
      },
      installation: { id: 1 },
    },
    octokit,
    repo: <T extends object>(params: T) => ({
      owner: owner.login,
      repo: "repo",
      ...params,
    }),
    log: { info: vi.fn() },
  }) as any;

describe("obtainRepoContext", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await deleteRepoContext(repositoryId);
  });

  test("reuses the cached context while the owner is unchanged", async () => {
    const first = await obtainRepoContext(
      appContext,
      createEvent(previousOwner),
    );
    const second = await obtainRepoContext(
      appContext,
      createEvent(previousOwner),
    );

    expect(second).toBe(first);
    expect(updateRepository).not.toHaveBeenCalled();
  });

  test("rebuilds a cached context of the previous owner and moves the repository", async () => {
    const cached = await obtainRepoContext(
      appContext,
      createEvent(previousOwner),
    );
    const afterTransfer = await obtainRepoContext(
      appContext,
      createEvent(newOwner),
    );

    expect(afterTransfer).not.toBe(cached);
    expect(afterTransfer.accountEmbed.id).toBe(newOwner.id);
    expect(updateRepository).toHaveBeenCalledWith(
      repositoryId,
      { $set: { account: newOwner, fullName: "new-owner/repo" } },
      undefined,
      { touchUpdated: false },
    );
    expect(findPrs).toHaveBeenCalledWith({
      "repo.id": repositoryId,
      "account.id": { $ne: newOwner.id },
    });
  });

  test("rebuilds a context still being built for the previous owner", async () => {
    const building = obtainRepoContext(appContext, createEvent(previousOwner));
    const afterTransfer = await obtainRepoContext(
      appContext,
      createEvent(newOwner),
    );

    const beforeTransfer = await building;

    expect(beforeTransfer.accountEmbed.id).toBe(previousOwner.id);
    expect(afterTransfer.accountEmbed.id).toBe(newOwner.id);
  });

  test("syncs the labels of a built context in place, keeping it", async () => {
    const built = await obtainRepoContext(
      appContext,
      createEvent(previousOwner),
    );
    expect(built.labels).toEqual({});
    built.options = {
      ...built.options,
      labels: {
        roles: { "code/approved": { name: "approved", color: "#238636" } },
        extra: [],
        toRemove: [],
      },
    };

    await syncRepoContextLabels(appContext, createEvent(previousOwner));

    expect(
      await obtainRepoContext(appContext, createEvent(previousOwner)),
    ).toBe(built);
    expect(built.labels["code/approved"]).toMatchObject({ name: "approved" });
    expect(built.protectedLabelIds).toEqual([
      built.labels["code/approved"]?.id,
    ]);
  });
});
