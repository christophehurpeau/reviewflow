import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { voidTeamSlack } from "../../context/slack/voidTeamSlack.ts";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

vi.mock("../../context/slack/initTeamSlack", () => ({
  initTeamSlack: () => Promise.resolve(voidTeamSlack()),
}));

nock.disableNetConnect();

const newAccount = { id: 999, login: "new-org", type: "Organization" };

const transferredPayload = {
  action: "transferred",
  repository: {
    id: 42,
    name: "reviewflow-test",
    full_name: "new-org/reviewflow-test",
    owner: newAccount,
  },
  changes: { owner: { from: { user: { id: 1, login: "previous-owner" } } } },
  installation: { id: 1 },
} as unknown as ProbotEvent<"repository.transferred">["payload"];

describe("repository transferred", (): void => {
  let probot: Probot;
  const partialUpdateByKeyRepository = vi.fn(() => Promise.resolve());
  const findAllPrs = vi.fn(() => Promise.resolve([]));
  const partialUpdateOnePr = vi.fn(() => Promise.resolve());
  const findAllAccountOptions = vi.fn(() =>
    Promise.resolve<{ _id: number }[]>([]),
  );

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp({
      orgs: {
        findByKey: () =>
          Promise.resolve({ _id: 999, login: "new-org", installationId: 1 }),
      },
      repositories: { partialUpdateByKey: partialUpdateByKeyRepository },
      prs: { findAll: findAllPrs, partialUpdateOne: partialUpdateOnePr },
      accountOptions: { findAll: findAllAccountOptions },
    });
  });

  test("moves the repository to the account it was transferred to", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: transferredPayload,
    });

    expect(partialUpdateByKeyRepository).toHaveBeenCalledWith(
      42,
      { $set: { account: newAccount, fullName: "new-org/reviewflow-test" } },
      undefined,
      { touchUpdated: false },
    );
    expect(findAllPrs).toHaveBeenCalledWith({
      "repo.id": 42,
      "account.id": { $ne: 999 },
    });
  });

  test("disables the options sync of the previous owner, not the new one's", async (): Promise<void> => {
    const partialUpdateByKeyAccountOptions = vi.fn(() => Promise.resolve());
    findAllAccountOptions.mockResolvedValueOnce([{ _id: 1 }, { _id: 999 }]);
    probot = await initializeProbotApp({
      orgs: {
        findByKey: () =>
          Promise.resolve({ _id: 999, login: "new-org", installationId: 1 }),
      },
      repositories: { partialUpdateByKey: partialUpdateByKeyRepository },
      prs: { findAll: findAllPrs, partialUpdateOne: partialUpdateOnePr },
      accountOptions: {
        findAll: findAllAccountOptions,
        findByKey: (id: number) =>
          Promise.resolve({
            _id: id,
            accountType: "Organization",
            options: {},
            repositorySync: {
              repository: { id: 42, name: "reviewflow-test" },
              blobSha: "blob",
              commitSha: "commit",
            },
          }),
        partialUpdateByKey: partialUpdateByKeyAccountOptions,
      },
    });

    await probot.receive({
      id: "1",
      name: "repository",
      payload: transferredPayload,
    });

    expect(findAllAccountOptions).toHaveBeenCalledWith({
      "repositorySync.repository.id": 42,
      "repositorySync.disabled": { $exists: false },
    });
    expect(partialUpdateByKeyAccountOptions).toHaveBeenCalledTimes(1);
    expect(partialUpdateByKeyAccountOptions).toHaveBeenCalledWith(
      1,
      {
        $set: {
          "repositorySync.disabled": {
            reason:
              "new-org/reviewflow-test was transferred to another account",
            at: expect.any(Date),
          },
        },
        $unset: { "repositorySync.pending": true },
      },
      { repositorySync: { $exists: true } },
      { allowNotFound: true },
    );
  });
});
