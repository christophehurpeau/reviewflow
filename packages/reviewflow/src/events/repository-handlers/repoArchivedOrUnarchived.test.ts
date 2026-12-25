import { beforeEach, describe, expect, test, vi } from "vitest";
import { NotFoundError } from "liwi-store";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const buildPayload = (
  action: "archived" | "unarchived",
): ProbotEvent<"repository.archived">["payload"] =>
  ({
    action,
    repository: {
      id: 42,
      name: "reviewflow-test",
      full_name: "reviewflow/reviewflow-test",
      owner: { id: 1, login: "reviewflow", type: "Organization" },
    },
    installation: { id: 1 },
  }) as unknown as ProbotEvent<"repository.archived">["payload"];

describe("repository archived or unarchived", (): void => {
  let probot: Probot;
  const deleteManyPrs = vi.fn(() => Promise.resolve());
  const deleteManyLabels = vi.fn(() => Promise.resolve());
  const deleteManyRepositories = vi.fn(() => Promise.resolve());
  const partialUpdateByKeyRepository = vi.fn(() => Promise.resolve());
  const findAllAccountOptions = vi.fn(() => Promise.resolve([{ _id: 1 }]));
  const partialUpdateByKeyAccountOptions = vi.fn(() => Promise.resolve());

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp({
      prs: { deleteMany: deleteManyPrs },
      labels: { deleteMany: deleteManyLabels },
      repositories: {
        deleteMany: deleteManyRepositories,
        partialUpdateByKey: partialUpdateByKeyRepository,
      },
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
  });

  test("flags the repository and drops its open pull requests when archived", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: buildPayload("archived"),
    });

    expect(partialUpdateByKeyRepository).toHaveBeenCalledWith(42, {
      $set: { archived: true },
    });
    expect(deleteManyPrs).toHaveBeenCalledWith({
      "repo.id": 42,
      isClosed: false,
    });
    expect(deleteManyLabels).not.toHaveBeenCalled();
    expect(deleteManyRepositories).not.toHaveBeenCalled();
  });

  test("disables the options sync with the repository when archived", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: buildPayload("archived"),
    });

    expect(findAllAccountOptions).toHaveBeenCalledWith({
      "repositorySync.repository.id": 42,
      "repositorySync.disabled": { $exists: false },
    });
    expect(partialUpdateByKeyAccountOptions).toHaveBeenCalledWith(
      1,
      {
        $set: {
          "repositorySync.disabled": {
            reason: "reviewflow/reviewflow-test was archived",
            at: expect.any(Date),
          },
        },
        $unset: { "repositorySync.pending": true },
      },
      { repositorySync: { $exists: true } },
      { allowNotFound: true },
    );
  });

  test("still drops the open pull requests when the repository is not stored", async (): Promise<void> => {
    partialUpdateByKeyRepository.mockRejectedValueOnce(new NotFoundError());

    await probot.receive({
      id: "1",
      name: "repository",
      payload: buildPayload("archived"),
    });

    expect(deleteManyPrs).toHaveBeenCalledWith({
      "repo.id": 42,
      isClosed: false,
    });
  });

  test("clears the flag when unarchived", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: buildPayload("unarchived"),
    });

    expect(partialUpdateByKeyRepository).toHaveBeenCalledWith(42, {
      $set: { archived: false },
    });
    expect(deleteManyPrs).not.toHaveBeenCalled();
    expect(findAllAccountOptions).not.toHaveBeenCalled();
  });
});
