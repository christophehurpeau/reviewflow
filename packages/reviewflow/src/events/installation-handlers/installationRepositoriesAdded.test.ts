import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const account = { id: 64_312_233, login: "reviewflow", type: "Organization" };
const sender = { id: 1, login: "jane-doe", type: "User" };
const repositoriesAdded = [
  { id: 42, name: "reviewflow-test", full_name: "reviewflow/reviewflow-test" },
];

const addedPayload = {
  action: "added",
  installation: { id: 7, account },
  repository_selection: "selected",
  repositories_added: repositoriesAdded,
  repositories_removed: [],
  sender,
} as unknown as ProbotEvent<"installation_repositories.added">["payload"];

describe("installation repositories added", (): void => {
  let probot: Probot;
  const enqueue = vi.fn(() => Promise.resolve());

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp({}, { repositoryImports: { enqueue } });
  });

  test("imports each added repository", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "installation_repositories",
      payload: addedPayload,
    });

    expect(enqueue).toHaveBeenCalledWith({
      installationId: 7,
      account,
      sender,
      repositories: repositoriesAdded,
    });
  });
});
