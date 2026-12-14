import { describe, expect, it, vi } from "vitest";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import {
  parseAccountOptionsInput,
  resolveAccountOptionsInput,
} from "./accountOptionsInput.ts";
import type { AccountOptionsOctokit } from "./syncRepositoryGithub.ts";

const createOctokit = (
  accounts: Record<string, { id: number; login: string }>,
): {
  octokit: AccountOptionsOctokit;
  getByUsername: ReturnType<typeof vi.fn>;
} => {
  const getByUsername = vi.fn(({ username }: { username: string }) => {
    const account = accounts[username];
    return account
      ? Promise.resolve({ data: account })
      : Promise.reject(Object.assign(new Error("Not Found"), { status: 404 }));
  });
  return {
    octokit: {
      rest: { users: { getByUsername } },
    } as unknown as AccountOptionsOctokit,
    getByUsername,
  };
};

const parse = (value: unknown) => {
  const result = parseAccountOptionsInput(value);
  if (!result.valid) throw new Error(result.reason);
  return result.input;
};

describe("parseAccountOptionsInput", () => {
  it("refuses what is not an object", () => {
    expect(parseAccountOptionsInput([])).toEqual({
      valid: false,
      reason: "options must be an object",
    });
  });

  it("refuses an unknown key", () => {
    expect(parseAccountOptionsInput({ autoMerge: true })).toEqual({
      valid: false,
      reason: "`autoMerge` is not an option",
    });
  });

  it("gives the defaults of missing keys", () => {
    expect(parseAccountOptionsInput({ cleanTitle: false })).toEqual({
      valid: true,
      input: expect.objectContaining({
        cleanTitle: false,
        autoAssignToCreator: true,
      }),
    });
  });
});

describe("resolveAccountOptionsInput", () => {
  it("looks up the id of an author sent as a login", async () => {
    const { octokit, getByUsername } = createOctokit({
      "renovate[bot]": { id: 29_139_614, login: "renovate[bot]" },
    });

    const options = await resolveAccountOptionsInput(
      octokit,
      parse({
        autoApproveLabel: {
          authors: [{ login: "renovate[bot]" }, { id: 7, login: "chris" }],
          allowedFiles: ["package.json"],
        },
      }),
    );

    expect(getByUsername).toHaveBeenCalledTimes(1);
    expect(options.autoApproveLabel).toEqual({
      authors: [
        { id: 29_139_614, login: "renovate[bot]" },
        { id: 7, login: "chris" },
      ],
      allowedFiles: ["package.json"],
    });
  });

  it("refuses a login no GitHub account has", async () => {
    const { octokit } = createOctokit({});

    const resolving = resolveAccountOptionsInput(
      octokit,
      parse({ autoApproveLabel: { authors: [{ login: "ghost-bot" }] } }),
    );

    await expect(resolving).rejects.toThrow(AccountOptionsWriteRefusalError);
    await expect(resolving).rejects.toMatchObject({
      status: 400,
      message: "No GitHub account has the login `ghost-bot`",
    });
  });

  it("refuses a repository without id", async () => {
    const { octokit } = createOctokit({});

    await expect(
      resolveAccountOptionsInput(
        octokit,
        parse({
          lintPullRequestTitleWithConventionalCommit: [{ name: "aquastats" }],
        }),
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: "The repository `aquastats` has no id",
    });
  });

  it("keeps the repositories and teams sent with their id", async () => {
    const { octokit } = createOctokit({});

    const options = await resolveAccountOptionsInput(
      octokit,
      parse({
        lintPullRequestTitleWithConventionalCommit: true,
        approveOnLabel: {
          labelNames: ["risk: low"],
          repositories: [{ id: 1, name: "aquastats" }],
          commitAuthorsTeams: [{ id: 2, name: "devs" }],
        },
      }),
    );

    expect(options).toEqual({
      autoAssignToCreator: true,
      cleanTitle: true,
      lintPullRequestTitleWithConventionalCommit: true,
      requiresReviewRequest: false,
      approveOnLabel: {
        labelNames: ["risk: low"],
        repositories: [{ id: 1, name: "aquastats" }],
        commitAuthorsTeams: [{ id: 2, name: "devs" }],
      },
    });
  });
});
