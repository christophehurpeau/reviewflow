import { describe, expect, test, vi } from "vitest";
import { readHeadRefActivities } from "./readHeadRefActivities.ts";

const createContext = (activities: unknown[]) => {
  const listActivities = vi.fn(() => Promise.resolve({ data: activities }));
  const context = {
    repo: <T>(params: T) => ({ owner: "reviewflow", repo: "test", ...params }),
    octokit: { rest: { repos: { listActivities } } },
  } as any;
  return { context, listActivities };
};

describe("readHeadRefActivities", () => {
  test("reads the pushes to the branch with the numeric id of their actor", async () => {
    const { context, listActivities } = createContext([
      {
        activity_type: "push",
        actor: { id: 4, login: "dev", type: "User", node_id: "U_kgDOAAAABA" },
        after: "head",
      },
    ]);

    await expect(readHeadRefActivities(context, "feature")).resolves.toEqual([
      {
        activityType: "push",
        actor: { id: 4, login: "dev", type: "User" },
        after: "head",
      },
    ]);
    expect(listActivities).toHaveBeenCalledWith(
      expect.objectContaining({ ref: "refs/heads/feature" }),
    );
  });

  test("keeps a push without actor, so it is not taken as an allowed pusher", async () => {
    const { context } = createContext([
      { activity_type: "push", actor: null, after: "head" },
    ]);

    await expect(readHeadRefActivities(context, "feature")).resolves.toEqual([
      { activityType: "push", actor: null, after: "head" },
    ]);
  });
});
