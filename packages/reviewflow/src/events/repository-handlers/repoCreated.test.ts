import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const owner = { id: 64_312_233, login: "reviewflow", type: "Organization" };
const sender = { id: 1, login: "jane-doe", type: "User" };
const repository = {
  id: 42,
  name: "reviewflow-test",
  full_name: "reviewflow/reviewflow-test",
  owner,
};

const createPayload = (installation?: { id: number }) =>
  ({
    action: "created",
    repository,
    installation,
    sender,
  }) as unknown as ProbotEvent<"repository.created">["payload"];

describe("repository created", (): void => {
  let probot: Probot;
  const enqueue = vi.fn(() => Promise.resolve());

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp({}, { repositoryImports: { enqueue } });
  });

  test("imports the repository", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: createPayload({ id: 7 }),
    });

    expect(enqueue).toHaveBeenCalledWith({
      installationId: 7,
      account: owner,
      sender,
      repositories: [repository],
    });
  });

  test("ignores an event without installation", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload: createPayload(),
    });

    expect(enqueue).not.toHaveBeenCalled();
  });
});
