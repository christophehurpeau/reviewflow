import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const newInstallationId = 7;

const account = { id: 64_312_233, login: "reviewflow", type: "Organization" };
const userAccount = { id: 42, login: "jane-doe", type: "User" };

const sender = { id: 1, login: "reviewflow", type: "User" };

const createPayload = (
  action: string,
  installationAccount = account,
  installationId = 1,
  repositories?: { id: number; full_name: string }[],
) =>
  ({
    action,
    installation: { id: installationId, account: installationAccount },
    repositories,
    sender,
  }) as unknown as ProbotEvent<"installation">["payload"];

const allowNotFound = { allowNotFound: true };

describe("installation", (): void => {
  let probot: Probot;
  const updateOrg = vi.fn(() => Promise.resolve());
  const updateUser = vi.fn(() => Promise.resolve());
  const findAllRepositories = vi.fn(() => Promise.resolve([{ _id: 42 }]));
  const deleteManyRepositories = vi.fn(() => Promise.resolve());
  const deleteManyPrs = vi.fn(() => Promise.resolve());
  const deleteManyLabels = vi.fn(() => Promise.resolve());
  const upsertOrg = vi.fn(() => Promise.resolve({ _id: account.id }));
  const upsertUser = vi.fn(() => Promise.resolve({ _id: userAccount.id }));
  const deleteManyOrgMembers = vi.fn(() => Promise.resolve());
  const deleteManyRepositoryImports = vi.fn(() => Promise.resolve());
  const deleteManyLabelsSyncs = vi.fn(() => Promise.resolve());
  const enqueueRepositoryImports = vi.fn(() => Promise.resolve());

  const receive = (payload: ProbotEvent<"installation">["payload"]) =>
    probot.receive({ id: "1", name: "installation", payload });

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp(
      {
        orgs: { partialUpdateByKey: updateOrg, upsertOne: upsertOrg },
        users: { partialUpdateByKey: updateUser, upsertOne: upsertUser },
        orgMembers: {
          upsertOne: () => Promise.resolve(),
          deleteMany: deleteManyOrgMembers,
          partialUpdateMany: () => Promise.resolve(),
        },
        repositories: {
          findAll: findAllRepositories,
          deleteMany: deleteManyRepositories,
        },
        prs: { deleteMany: deleteManyPrs },
        labels: { deleteMany: deleteManyLabels },
        repositoryImports: { deleteMany: deleteManyRepositoryImports },
        labelsSyncs: { deleteMany: deleteManyLabelsSyncs },
      },
      { repositoryImports: { enqueue: enqueueRepositoryImports } },
    );
  });

  test("deleted marks the org deleted, forgets its installation and removes everything mirrored for its repositories", async (): Promise<void> => {
    await receive(createPayload("deleted"));

    expect(updateOrg).toHaveBeenCalledWith(
      account.id,
      { $set: { status: "deleted" }, $unset: { installationId: true } },
      undefined,
      allowNotFound,
    );
    expect(findAllRepositories).toHaveBeenCalledWith({
      "account.id": account.id,
    });
    expect(deleteManyPrs).toHaveBeenCalledWith({ "account.id": account.id });
    expect(deleteManyLabels).toHaveBeenCalledWith({ "account.id": account.id });
    expect(deleteManyRepositories).toHaveBeenCalledWith({
      "account.id": account.id,
    });
    expect(deleteManyLabelsSyncs).toHaveBeenCalledWith({
      "account.id": account.id,
    });
    expect(deleteManyRepositoryImports).toHaveBeenCalledWith({
      "account.id": account.id,
    });
  });

  test("deleted forgets the installation of a user account", async (): Promise<void> => {
    await receive(createPayload("deleted", userAccount));

    expect(updateUser).toHaveBeenCalledWith(
      userAccount.id,
      { $set: { status: "deleted" }, $unset: { installationId: true } },
      undefined,
      allowNotFound,
    );
    expect(updateOrg).not.toHaveBeenCalled();
  });

  test("suspend marks the org suspended", async (): Promise<void> => {
    await receive(createPayload("suspend"));

    expect(updateOrg).toHaveBeenCalledWith(
      account.id,
      { $set: { status: "suspended" } },
      undefined,
      allowNotFound,
    );
    expect(upsertOrg).not.toHaveBeenCalled();
  });

  test("suspend marks a user account suspended", async (): Promise<void> => {
    await receive(createPayload("suspend", userAccount));

    expect(updateUser).toHaveBeenCalledWith(
      userAccount.id,
      { $set: { status: "suspended" } },
      undefined,
      allowNotFound,
    );
    expect(updateOrg).not.toHaveBeenCalled();
  });

  test.each(["created", "unsuspend"])(
    "%s resyncs the org members with the installation id of the event",
    async (action): Promise<void> => {
      nock("https://api.github.com")
        .get(`/orgs/${account.login}/members`)
        .query(true)
        .reply(200, [{ id: 10, login: "dev", type: "User" }])
        .get(`/orgs/${account.login}/teams`)
        .query(true)
        .reply(200, []);

      await receive(createPayload(action, account, newInstallationId));

      expect(upsertOrg).toHaveBeenCalledWith({
        _id: account.id,
        login: account.login,
        installationId: newInstallationId,
        status: "active",
      });
      expect(deleteManyOrgMembers).toHaveBeenCalledWith({
        "org.id": account.id,
        "user.id": { $not: { $in: [10] } },
      });
      expect(deleteManyPrs).not.toHaveBeenCalled();
      expect(nock.pendingMocks()).toEqual([]);
    },
  );

  test("created imports the repositories the installation was given", async (): Promise<void> => {
    const repositories = [
      { id: 42, full_name: "jane-doe/project" },
      { id: 43, full_name: "jane-doe/other" },
    ];
    await receive(
      createPayload("created", userAccount, newInstallationId, repositories),
    );

    expect(enqueueRepositoryImports).toHaveBeenCalledWith({
      installationId: newInstallationId,
      account: userAccount,
      sender,
      repositories,
    });
  });

  test("unsuspend imports no repository", async (): Promise<void> => {
    await receive(createPayload("unsuspend", userAccount, newInstallationId));

    expect(enqueueRepositoryImports).not.toHaveBeenCalled();
  });

  test("created resyncs a user account with the installation id of the event", async (): Promise<void> => {
    await receive(createPayload("created", userAccount, newInstallationId));

    expect(upsertUser).toHaveBeenCalledWith({
      _id: userAccount.id,
      login: userAccount.login,
      type: "User",
      installationId: newInstallationId,
      status: "active",
    });
    expect(upsertOrg).not.toHaveBeenCalled();
  });
});
