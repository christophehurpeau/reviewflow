import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import {
  fixturesAccountOptions,
  fixturesInstallationId,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
} from "../../tests/setup.ts";

nock.disableNetConnect();

const account = { id: 64_312_233, login: "reviewflow", type: "Organization" };
const repository = {
  id: 167_861_157,
  name: "reviewflow-test",
  full_name: "reviewflow/reviewflow-test",
  description: null,
  owner: account,
};

const receiveEdited = (probot: Probot, changes: object): Promise<void> =>
  probot.receive({
    id: "1",
    name: "repository",
    payload: {
      action: "edited",
      changes,
      repository,
      organization: account,
      installation: { id: fixturesInstallationId },
    } as any,
  });

describe("repository edited", (): void => {
  let probot: Probot;
  const partialUpdateOptions = vi.fn(() => Promise.resolve());

  beforeEach(async () => {
    vi.clearAllMocks();
    nock.cleanAll();
    probot = await initializeProbotApp({
      repositories: {
        findByKey: () =>
          Promise.resolve({
            _id: repository.id,
            account,
            fullName: repository.full_name,
          }),
        partialUpdateByKey: () => Promise.resolve(),
      },
      accountOptions: {
        findByKey: () =>
          Promise.resolve({
            _id: account.id,
            accountType: "Organization",
            options: fixturesAccountOptions,
            repositorySync: {
              repository: { id: repository.id, name: repository.name },
              blobSha: "stored-blob",
              commitSha: "commit",
            },
          }),
        partialUpdateByKey: partialUpdateOptions,
      },
    });
    mockAccessToken();
    mockLabels();
  });

  test("records a divergence when the new default branch holds other options", async (): Promise<void> => {
    nock("https://api.github.com")
      .get("/repos/reviewflow/reviewflow-test")
      .reply(200, {
        ...repository,
        private: true,
        archived: false,
        default_branch: "next",
      })
      .get("/repos/reviewflow/reviewflow-test/contents/reviewflow.json")
      .query({ ref: "next" })
      .reply(200, { type: "file", sha: "other-blob" })
      .get("/repos/reviewflow/reviewflow-test/commits")
      .query({ sha: "next", path: "reviewflow.json", per_page: 1 })
      .reply(200, [{ sha: "other-commit" }]);

    await receiveEdited(probot, { default_branch: { from: "main" } });

    expect(partialUpdateOptions).toHaveBeenCalledWith(account.id, {
      $set: {
        "repositorySync.divergence": {
          reason:
            "reviewflow.json changed in the repository without reviewflow applying it",
          commitSha: "other-commit",
          at: expect.any(Date),
        },
      },
    });
  });

  test("does not read the options for another change", async (): Promise<void> => {
    await receiveEdited(probot, { description: { from: "before" } });

    expect(partialUpdateOptions).not.toHaveBeenCalled();
  });
});
