import { describe, expect, test, vi } from "vitest";
import { readHeadRefActivities } from "./readHeadRefActivities.ts";

const createContext = (...responses: unknown[][]) => {
  const listActivities = vi.fn();
  for (const activities of responses) {
    listActivities.mockResolvedValueOnce({ data: activities });
  }
  const context = {
    repo: <T>(params: T) => ({ owner: "reviewflow", repo: "test", ...params }),
    octokit: { rest: { repos: { listActivities } } },
  } as any;
  return { context, listActivities };
};

const push = (after: string) => ({
  activity_type: "push",
  actor: { id: 4, login: "dev", type: "User", node_id: "U_kgDOAAAABA" },
  after,
});

const readOptions = { headRef: "feature", headSha: "head", retryDelaysMs: [0] };

describe("readHeadRefActivities", () => {
  test("reads the pushes to the branch with the numeric id of their actor", async () => {
    const { context, listActivities } = createContext([push("head")]);

    await expect(readHeadRefActivities(context, readOptions)).resolves.toEqual([
      {
        activityType: "push",
        actor: { id: 4, login: "dev", type: "User" },
        after: "head",
      },
    ]);
    expect(listActivities).toHaveBeenCalledTimes(1);
    expect(listActivities).toHaveBeenCalledWith(
      expect.objectContaining({ ref: "refs/heads/feature" }),
    );
  });

  test("keeps a push without actor, so it is not taken as an allowed pusher", async () => {
    const { context } = createContext([
      { activity_type: "push", actor: null, after: "head" },
    ]);

    await expect(readHeadRefActivities(context, readOptions)).resolves.toEqual([
      { activityType: "push", actor: null, after: "head" },
    ]);
  });

  test("reads again when the push of the head is not listed yet", async () => {
    const { context, listActivities } = createContext(
      [push("previous")],
      [push("head"), push("previous")],
    );

    const activities = await readHeadRefActivities(context, readOptions);

    expect(activities.map(({ after }) => after)).toEqual(["head", "previous"]);
    expect(listActivities).toHaveBeenCalledTimes(2);
  });

  test("returns the last list read when the head never shows up", async () => {
    const { context, listActivities } = createContext(
      [push("previous")],
      [push("other")],
    );

    const activities = await readHeadRefActivities(context, readOptions);

    expect(activities.map(({ after }) => after)).toEqual(["other"]);
    expect(listActivities).toHaveBeenCalledTimes(2);
  });
});
