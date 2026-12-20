import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const payload = {
  action: "deleted",
  repository: {
    id: 42,
    name: "reviewflow-test",
    full_name: "reviewflow/reviewflow-test",
    owner: { id: 1, login: "reviewflow", type: "Organization" },
  },
  installation: { id: 1 },
} as unknown as ProbotEvent<"repository.deleted">["payload"];

describe("repository deleted", (): void => {
  let probot: Probot;
  const deleteManyPrs = vi.fn(() => Promise.resolve());
  const deleteManyLabels = vi.fn(() => Promise.resolve());
  const deleteManyRepositories = vi.fn(() => Promise.resolve());
  const countPrs = vi.fn(() => Promise.resolve(0));
  const scheduleUpdateOrg = vi.fn(() => Promise.resolve());
  const org = { _id: 1, login: "reviewflow", status: "active" };

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp(
      {
        orgs: { findByKey: () => Promise.resolve(org) },
        prs: { deleteMany: deleteManyPrs, count: countPrs },
        labels: { deleteMany: deleteManyLabels },
        repositories: { deleteMany: deleteManyRepositories },
      },
      { slackHome: { scheduleUpdateOrg } },
    );
  });

  test("removes everything mirrored for the repository", async (): Promise<void> => {
    await probot.receive({
      id: "1",
      name: "repository",
      payload,
    });

    expect(deleteManyPrs).toHaveBeenCalledWith({ "repo.id": 42 });
    expect(deleteManyLabels).toHaveBeenCalledWith({ "repo.id": 42 });
    expect(deleteManyRepositories).toHaveBeenCalledWith({ _id: 42 });
    expect(scheduleUpdateOrg).not.toHaveBeenCalled();
  });

  test("rebuilds the slack homes of the org when it had open pull requests", async (): Promise<void> => {
    countPrs.mockResolvedValueOnce(1);

    await probot.receive({ id: "1", name: "repository", payload });

    expect(scheduleUpdateOrg).toHaveBeenCalledWith(expect.anything(), org);
  });
});
