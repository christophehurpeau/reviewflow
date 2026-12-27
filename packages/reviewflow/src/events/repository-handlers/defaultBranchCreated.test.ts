import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { deleteRepoContext } from "../../context/repoContext.ts";
import {
  fixturesInstallationId,
  initializeProbotApp,
  mockAccessToken,
  mockLabels,
  nock,
} from "../../tests/setup.ts";

nock.disableNetConnect();

const repository = {
  id: 167_861_157,
  name: "reviewflow-test",
  full_name: "reviewflow/reviewflow-test",
  default_branch: "main",
  owner: { id: 64_312_233, login: "reviewflow", type: "Organization" },
};

const storedRepository = (defaultBranch: string | null) => ({
  _id: repository.id,
  account: { id: 64_312_233, login: "reviewflow", type: "Organization" },
  fullName: repository.full_name,
  settings: {
    defaultBranch,
    defaultBranchProtectionRules: null,
    lastUpdated: new Date(2099, 0, 1),
  },
});

describe("default branch created", (): void => {
  const partialUpdateByKeyRepository = vi.fn(() => Promise.resolve());

  const receivePush = async (
    defaultBranch: string | null,
    payload: { created: boolean; ref: string },
  ): Promise<void> => {
    const probot: Probot = await initializeProbotApp({
      repositories: {
        findByKey: () => Promise.resolve(storedRepository(defaultBranch)),
        partialUpdateByKey: partialUpdateByKeyRepository,
      },
    });
    await probot.receive({
      id: "1",
      name: "push",
      payload: {
        ...payload,
        repository,
        pusher: { name: "jane-doe" },
        installation: { id: fixturesInstallationId },
        commits: [],
      } as any,
    });
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    nock.cleanAll();
    await deleteRepoContext(repository.id);
    mockAccessToken();
    mockLabels();
  });

  test("the first push of an empty repository refreshes its settings", async (): Promise<void> => {
    await receivePush(null, { created: true, ref: "refs/heads/main" });

    expect(partialUpdateByKeyRepository).toHaveBeenCalledWith(
      repository.id,
      {
        $set: { settings: expect.objectContaining({ defaultBranch: "main" }) },
      },
      undefined,
      { touchUpdated: false },
    );
  });

  test.each([
    ["another branch created", null, { created: true, ref: "refs/heads/fix" }],
    [
      "a push to an existing default branch",
      null,
      { created: false, ref: "refs/heads/main" },
    ],
    [
      "a default branch already known",
      "main",
      { created: true, ref: "refs/heads/main" },
    ],
  ] as const)(
    "%s refreshes nothing",
    async (_, defaultBranch, payload): Promise<void> => {
      await receivePush(defaultBranch, payload);

      expect(partialUpdateByKeyRepository).not.toHaveBeenCalledWith(
        repository.id,
        { $set: { settings: expect.anything() } },
        undefined,
        { touchUpdated: false },
      );
    },
  );
});
