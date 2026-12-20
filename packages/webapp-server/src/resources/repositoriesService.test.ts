import { describe, expect, it } from "vitest";
import type { AccountOptionsDocument } from "@reviewflow/core";
import type { AccountLabels } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { createRepositoriesService } from "./repositoriesService.ts";

const scopes: MembershipScopes = { watch: () => () => {} };

const loggedInUser: AuthenticatedWsUser = {
  id: 42,
  login: "christophehurpeau",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: Date.now(),
};

const repositoryId = 30;

const accountLabels: AccountLabels = {
  roles: { "merge/automerge": { name: "automerge", color: "#238636" } },
  extra: [],
  toRemove: ["wontfix"],
};

const createService = ({
  options,
  syncPending = false,
}: {
  options?: AccountOptionsDocument["options"];
  syncPending?: boolean;
}) => {
  const mongoStores: any = {
    repositories: {
      findByKey: (id: number) =>
        Promise.resolve(
          id === repositoryId
            ? {
                _id: repositoryId,
                account: { id: loggedInUser.id },
                fullName: "christophehurpeau/own",
                labelRoles: { "merge/automerge": 1 },
              }
            : { _id: id, account: { id: 1 }, fullName: "other/secret" },
        ),
    },
    labels: {
      findAll: () =>
        Promise.resolve([
          { _id: 1, name: "renamed", color: "238636", description: null },
          { _id: 2, name: "wontfix", color: "ffffff", description: null },
        ]),
    },
    accountOptions: {
      findByKey: () =>
        Promise.resolve(
          options ? { _id: loggedInUser.id, options } : undefined,
        ),
    },
    labelsSyncs: {
      findByKey: () =>
        Promise.resolve(syncPending ? { _id: repositoryId } : undefined),
    },
  };
  return createRepositoriesService({ mongoStores }, scopes);
};

describe("getRepositoryLabels", () => {
  it("links the labels of the repository to the account's", async () => {
    const service = createService({
      options: { ...defaultAccountOptions, labels: accountLabels },
      syncPending: true,
    });

    const labels = await service.operations.getRepositoryLabels(
      { accountId: loggedInUser.id, repositoryId },
      loggedInUser,
    );

    expect(labels).toEqual({
      labels: [
        expect.objectContaining({
          id: 1,
          config: { kind: "role", role: "merge/automerge", upToDate: false },
        }),
        expect.objectContaining({ id: 2, config: { kind: "toRemove" } }),
      ],
      missing: [],
      syncPending: true,
    });
  });

  it("reads the default labels of an account without options", async () => {
    const labels = await createService({}).operations.getRepositoryLabels(
      { accountId: loggedInUser.id, repositoryId },
      loggedInUser,
    );

    expect(labels.missing.map(({ role }) => role)).toEqual([
      "checks/failed",
      "breaking-changes",
    ]);
  });

  it("refuses a repository of another account", async () => {
    await expect(
      createService({}).operations.getRepositoryLabels(
        { accountId: loggedInUser.id, repositoryId: 20 },
        loggedInUser,
      ),
    ).rejects.toThrow("Unknown repository");
  });
});
