import { describe, expect, it } from "vitest";
import type { RepoContext } from "../../../context/repoContext.ts";
import { checkIfBotRequestsAutoMergeOnOpen } from "./checkIfBotRequestsAutoMergeOnOpen.ts";

const repoContext = { config: {} } as unknown as RepoContext;
const baseRepo = { id: 1 };
const forkRepo = { id: 2 };

describe("checkIfBotRequestsAutoMergeOnOpen", () => {
  it.each([
    ["a GitHub App", { login: "renovate[bot]", type: "Bot" }, baseRepo, true],
    ["a -bot login", { login: "renovate-bot", type: "User" }, baseRepo, true],
    ["a -bot login from a fork", { login: "mallory-bot" }, forkRepo, false],
    [
      "a GitHub App from a fork",
      { login: "x[bot]", type: "Bot" },
      forkRepo,
      false,
    ],
    ["a -bot login from a deleted fork", { login: "mallory-bot" }, null, false],
    ["a person", { login: "alice", type: "User" }, baseRepo, false],
  ])("asks for %s", (_name, user, headRepo, expected) => {
    expect(
      checkIfBotRequestsAutoMergeOnOpen(repoContext, {
        user,
        head: { repo: headRepo },
        base: { repo: baseRepo },
      }),
    ).toBe(expected);
  });
});
