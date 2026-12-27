import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const publicizedPayload = {
  action: "publicized",
  repository: {
    id: 42,
    name: "settings",
    full_name: "reviewflow/settings",
    private: false,
    owner: { id: 1, login: "reviewflow", type: "Organization" },
  },
  installation: { id: 1 },
} as unknown as ProbotEvent<"repository.publicized">["payload"];

describe("repository publicized", (): void => {
  let probot: Probot;
  const findAll = vi.fn(() => Promise.resolve([{ _id: 1 }]));
  const partialUpdateByKey = vi.fn(() => Promise.resolve());

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp({
      accountOptions: {
        findAll,
        findByKey: (id: number) =>
          Promise.resolve({
            _id: id,
            accountType: "Organization",
            options: {},
            repositorySync: {
              repository: { id: 42, name: "settings" },
              blobSha: "blob",
              commitSha: "commit",
            },
          }),
        partialUpdateByKey,
      },
    });
  });

  test("disables the options sync with the repository", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: publicizedPayload,
    });

    expect(findAll).toHaveBeenCalledWith({
      "repositorySync.repository.id": 42,
      "repositorySync.disabled": { $exists: false },
    });
    expect(partialUpdateByKey).toHaveBeenCalledWith(
      1,
      {
        $set: {
          "repositorySync.disabled": {
            reason: "reviewflow/settings was made public",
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
