import { beforeEach, describe, expect, test, vi } from "vitest";
import type { Probot } from "probot";
import { initializeProbotApp, nock } from "../../tests/setup.ts";
import type { ProbotEvent } from "../probot-types.ts";

nock.disableNetConnect();

const removedPayload = {
  action: "removed",
  installation: {
    id: 1,
    account: { id: 64_312_233, login: "reviewflow", type: "Organization" },
  },
  repository_selection: "selected",
  repositories_removed: [
    {
      id: 42,
      name: "reviewflow-test",
      full_name: "reviewflow/reviewflow-test",
    },
    { id: 43, name: "other", full_name: "reviewflow/other" },
  ],
  sender: { id: 1, login: "reviewflow", type: "User" },
} as unknown as ProbotEvent<"installation_repositories.removed">["payload"];

describe("installation repositories removed", (): void => {
  let probot: Probot;
  const deleteManyPrs = vi.fn(() => Promise.resolve());
  const deleteManyLabels = vi.fn(() => Promise.resolve());
  const deleteManyRepositories = vi.fn(() => Promise.resolve());
  const deleteManyRepositoryImports = vi.fn(() => Promise.resolve());
  const deleteManyLabelsSyncs = vi.fn(() => Promise.resolve());
  const countPrs = vi.fn(() => Promise.resolve(0));
  const scheduleUpdateOrg = vi.fn(() => Promise.resolve());
  const org = { _id: 64_312_233, login: "reviewflow", status: "active" };

  beforeEach(async () => {
    vi.clearAllMocks();
    probot = await initializeProbotApp(
      {
        orgs: { findByKey: () => Promise.resolve(org) },
        prs: { deleteMany: deleteManyPrs, count: countPrs },
        labels: { deleteMany: deleteManyLabels },
        repositories: { deleteMany: deleteManyRepositories },
        repositoryImports: { deleteMany: deleteManyRepositoryImports },
        labelsSyncs: { deleteMany: deleteManyLabelsSyncs },
      },
      { slackHome: { scheduleUpdateOrg } },
    );
  });

  const receive = () =>
    probot.receive({
      id: "1",
      name: "installation_repositories",
      payload: removedPayload,
    });

  test("removes everything mirrored for each removed repository", async (): Promise<void> => {
    await receive();

    expect(deleteManyPrs).toHaveBeenCalledWith({ "repo.id": 42 });
    expect(deleteManyPrs).toHaveBeenCalledWith({ "repo.id": 43 });
    expect(deleteManyLabels).toHaveBeenCalledWith({ "repo.id": 42 });
    expect(deleteManyLabels).toHaveBeenCalledWith({ "repo.id": 43 });
    expect(deleteManyRepositories).toHaveBeenCalledWith({ _id: 42 });
    expect(deleteManyRepositories).toHaveBeenCalledWith({ _id: 43 });
    expect(deleteManyRepositoryImports).toHaveBeenCalledWith({ _id: 42 });
    expect(deleteManyRepositoryImports).toHaveBeenCalledWith({ _id: 43 });
    expect(deleteManyLabelsSyncs).toHaveBeenCalledWith({ _id: 42 });
    expect(deleteManyLabelsSyncs).toHaveBeenCalledWith({ _id: 43 });
  });

  test("leaves the slack homes alone when no open pull request was removed", async (): Promise<void> => {
    await receive();

    expect(countPrs).toHaveBeenCalledWith({ "repo.id": 42, isClosed: false });
    expect(scheduleUpdateOrg).not.toHaveBeenCalled();
  });

  test("rebuilds the slack homes of the org when open pull requests were removed", async (): Promise<void> => {
    countPrs.mockResolvedValueOnce(2);

    await receive();

    expect(scheduleUpdateOrg).toHaveBeenCalledTimes(1);
    expect(scheduleUpdateOrg).toHaveBeenCalledWith(expect.anything(), org);
  });
});
