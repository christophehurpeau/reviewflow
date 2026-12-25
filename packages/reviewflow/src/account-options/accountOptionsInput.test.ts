import { describe, expect, it, vi } from "vitest";
import {
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import { AccountOptionsWriteRefusalError } from "./AccountOptionsWriteRefusalError.ts";
import {
  parseAccountOptionsInput,
  resolveAccountOptionsInput,
} from "./accountOptionsInput.ts";
import type {
  AccountOptionsOctokit,
  GithubAccountByIdOctokit,
} from "./syncRepositoryGithub.ts";

interface GithubAccount {
  id: number;
  login: string;
}

const foundOrNotFound = (account: GithubAccount | undefined) =>
  account
    ? Promise.resolve({ data: account })
    : Promise.reject(Object.assign(new Error("Not Found"), { status: 404 }));

const createOctokit = (
  accounts: GithubAccount[],
): {
  octokit: AccountOptionsOctokit & GithubAccountByIdOctokit;
  getByUsername: ReturnType<typeof vi.fn>;
  request: ReturnType<typeof vi.fn>;
} => {
  const getByUsername = vi.fn(({ username }: { username: string }) =>
    foundOrNotFound(accounts.find(({ login }) => login === username)),
  );
  const request = vi.fn(
    (route: string, { account_id }: { account_id: number }) =>
      foundOrNotFound(accounts.find(({ id }) => id === account_id)),
  );
  return {
    octokit: {
      request,
      rest: { users: { getByUsername } },
    } as unknown as AccountOptionsOctokit & GithubAccountByIdOctokit,
    getByUsername,
    request,
  };
};

const parse = (value: Record<string, unknown>) => {
  const result = parseAccountOptionsInput({
    labels: defaultAccountLabels,
    ...value,
  });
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

  it("refuses options without labels", () => {
    expect(parseAccountOptionsInput({ cleanTitle: false })).toEqual({
      valid: false,
      reason: "`labels` is required",
    });
  });

  it("gives the defaults of missing keys", () => {
    expect(
      parseAccountOptionsInput({
        cleanTitle: false,
        labels: defaultAccountLabels,
      }),
    ).toEqual({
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
    const { octokit, getByUsername } = createOctokit([
      { id: 29_139_614, login: "renovate[bot]" },
      { id: 7, login: "chris" },
    ]);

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
    const { octokit } = createOctokit([]);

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

  it("replaces the login sent with an id by the one GitHub has for it", async () => {
    const { octokit, request } = createOctokit([
      { id: 29_139_614, login: "renovate[bot]" },
    ]);

    const options = await resolveAccountOptionsInput(
      octokit,
      parse({
        autoApproveLabel: { authors: [{ id: 29_139_614, login: "chris" }] },
      }),
    );

    expect(request).toHaveBeenCalledWith("GET /user/{account_id}", {
      account_id: 29_139_614,
    });
    expect(options.autoApproveLabel).toEqual({
      authors: [{ id: 29_139_614, login: "renovate[bot]" }],
    });
  });

  it("refuses an id no GitHub account has, naming it", async () => {
    const { octokit } = createOctokit([]);

    await expect(
      resolveAccountOptionsInput(
        octokit,
        parse({
          autoApproveLabel: { authors: [{ id: 404, login: "renovate[bot]" }] },
        }),
      ),
    ).rejects.toMatchObject({
      status: 400,
      message: "No GitHub account has the id 404 (`renovate[bot]`)",
    });
  });

  it("refuses a repository without id", async () => {
    const { octokit } = createOctokit([]);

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
    const { octokit } = createOctokit([]);

    const options = await resolveAccountOptionsInput(
      octokit,
      parse({
        lintPullRequestTitleWithConventionalCommit: true,
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [{ id: 1, name: "aquastats" }],
            commitAuthorsTeams: [{ id: 2, name: "devs" }],
            slackChannelOnMerge: "C0123ABCD",
          },
        ],
      }),
    );

    expect(options).toEqual({
      ...defaultAccountOptions,
      autoAssignToCreator: true,
      cleanTitle: true,
      lintPullRequestTitleWithConventionalCommit: true,
      requiresReviewRequest: false,
      labels: defaultAccountLabels,
      prDefaultOptions: defaultAccountOptions.prDefaultOptions,
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          repositories: [{ id: 1, name: "aquastats" }],
          commitAuthorsTeams: [{ id: 2, name: "devs" }],
          slackChannelOnMerge: "C0123ABCD",
        },
      ],
    });
  });
});
