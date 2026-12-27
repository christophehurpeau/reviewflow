import { describe, expect, it } from "vitest";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import { checkIfBotRequestsAutoMergeOnOpen } from "./checkIfBotRequestsAutoMergeOnOpen.ts";

const repoContext = {
  options: { botUsers: [] },
} as unknown as RepoContext;
const createContext = (permission: string) =>
  ({
    repo: (params: object) => params,
    octokit: {
      rest: {
        repos: {
          getCollaboratorPermissionLevel: () =>
            Promise.resolve({ data: { permission } }),
        },
      },
    },
  }) as unknown as ProbotEvent<"pull_request.opened">;

const baseRepo = { id: 1 };
const forkRepo = { id: 2 };

describe("checkIfBotRequestsAutoMergeOnOpen", () => {
  it.each([
    [
      "a GitHub App",
      { id: 1, login: "renovate[bot]", type: "Bot" },
      baseRepo,
      true,
    ],
    [
      "a -bot login",
      { id: 2, login: "renovate-bot", type: "User" },
      baseRepo,
      true,
    ],
    [
      "a -bot login from a fork",
      { id: 3, login: "mallory-bot" },
      forkRepo,
      false,
    ],
    [
      "a GitHub App from a fork",
      { id: 4, login: "x[bot]", type: "Bot" },
      forkRepo,
      false,
    ],
    [
      "a -bot login from a deleted fork",
      { id: 5, login: "mallory-bot" },
      null,
      false,
    ],
    ["a person", { id: 6, login: "alice", type: "User" }, baseRepo, false],
  ])("asks for %s", async (_name, user, headRepo, expected) => {
    expect(
      await checkIfBotRequestsAutoMergeOnOpen(
        createContext("write"),
        repoContext,
        { user, head: { repo: headRepo }, base: { repo: baseRepo } },
      ),
    ).toBe(expected);
  });

  it("does not ask for a -bot login without write access", async () => {
    expect(
      await checkIfBotRequestsAutoMergeOnOpen(
        createContext("read"),
        repoContext,
        {
          user: { id: 2, login: "mallory-bot", type: "User" },
          head: { repo: baseRepo },
          base: { repo: baseRepo },
        },
      ),
    ).toBe(false);
  });
});
