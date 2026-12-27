import { beforeEach, describe, expect, test, vi } from "vitest";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { syncAutoApproval } from "./syncAutoApproval.ts";
import { hashAutoApproveLabelOption } from "./utils/restrictedApprobation.ts";

const botUser = { id: 1, login: "reviewflow-dev[bot]", type: "Bot" };
const renovateUser = { id: 2, login: "renovate[bot]", type: "Bot" };
const humanUser = { id: 3, login: "human", type: "User" };
const suffixBotUser = { id: 8, login: "human-bot", type: "User" };
const githubActionsUser = { id: 7, login: "github-actions[bot]", type: "Bot" };
const autoApproveOption = { authors: [renovateUser] };
const autoApproveLabel = { id: 10, name: ":white_check_mark: bot approval" };

interface FakeReview {
  id?: number;
  user: typeof botUser;
  state: string;
  author_association?: string;
}

const createHeadRefActivity = (
  activityType: string,
  actor: typeof botUser,
  after = "head",
) => ({ activity_type: activityType, actor, after });

const createContext = (
  reviews: FakeReview[],
  commitAuthors: unknown[],
  headRefActivities: unknown[] | Error = [],
  permissionsByLogin: Record<string, string> = { human: "write" },
) => {
  const listReviews = vi.fn();
  const listCommits = vi.fn();
  const createReview = vi.fn();
  const dismissReview = vi.fn();
  const listActivities = vi.fn(() =>
    headRefActivities instanceof Error
      ? Promise.reject(headRefActivities)
      : Promise.resolve({ data: headRefActivities }),
  );
  const context = {
    repo: <T>(params: T) => params,
    pullRequest: <T>(params: T) => params,
    log: { error: vi.fn() },
    octokit: {
      rest: {
        pulls: { listReviews, listCommits, createReview, dismissReview },
        repos: {
          listActivities,
          getCollaboratorPermissionLevel: ({
            username,
          }: {
            username: string;
          }) =>
            Promise.resolve({
              data: { permission: permissionsByLogin[username] ?? "none" },
            }),
        },
      },
      paginate: (
        method: unknown,
        params: unknown,
        mapFn: (res: { data: unknown[] }) => unknown = ({ data }) => data,
      ) =>
        Promise.resolve(
          mapFn({
            data:
              method === listReviews
                ? reviews.map((review) => ({
                    ...review,
                    submitted_at: "2026-12-01T00:00:00Z",
                  }))
                : commitAuthors.map((author) => ({ author })),
          }),
        ),
    },
  };
  return { context: context as any, createReview, dismissReview };
};

const aquastats = { id: 360_665_669, name: "aquastats" };

const repoContext = {
  config: {},
  options: {
    ...defaultAccountOptions,
    approveOnLabel: [
      {
        labelNames: ["risk: low"],
        repositories: [aquastats],
      },
    ],
  },
  repoEmbed: aquastats,
  labels: { "review/auto-approve": autoApproveLabel },
} as unknown as RepoContext;

const createPullRequest = (labelNames: string[], user = renovateUser) =>
  ({
    number: 1,
    state: "open",
    user,
    labels: labelNames.map((name) => ({ name })),
    head: {
      sha: "head",
      ref: "feature",
      repo: { full_name: "org/aquastats" },
    },
    base: { repo: { full_name: "org/aquastats" } },
    requested_reviewers: [],
    requested_teams: [],
  }) as unknown as PullRequestWithDecentData;

const createPersistence = (
  autoApprovedHeadSha?: string,
  autoApprovedOption?: string,
) => {
  const partialUpdateOne = vi.fn();
  return {
    appContext: {
      mongoStores: { prs: { partialUpdateOne } },
    } as unknown as AppContext,
    reviewflowPrContext: {
      reviewflowPr: { autoApprovedHeadSha, autoApprovedOption },
    } as unknown as ReviewflowPrContext,
    partialUpdateOne,
  };
};

vi.stubEnv("REVIEWFLOW_NAME", "reviewflow-dev");

describe("syncAutoApproval", () => {
  let reviews: FakeReview[];
  beforeEach(() => {
    reviews = [{ user: botUser, state: "APPROVED" }];
  });

  test("requests changes once the approveOnLabel label is removed", async () => {
    const { context, createReview } = createContext(reviews, []);
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe("REQUEST_CHANGES");
    expect(createReview).toHaveBeenCalledWith({
      event: "REQUEST_CHANGES",
      commit_id: "head",
      body: "Waiting for another human review: the `risk: low` label was removed.",
    });
  });

  test("dismisses its own review rather than approve once a member approves", async () => {
    const { context, createReview, dismissReview } = createContext(
      [
        { id: 20, user: botUser, state: "APPROVED" },
        { id: 21, user: botUser, state: "CHANGES_REQUESTED" },
        {
          id: 22,
          user: humanUser,
          state: "APPROVED",
          author_association: "MEMBER",
        },
      ],
      [],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe("DISMISS");
    expect(createReview).not.toHaveBeenCalled();
    expect(dismissReview).toHaveBeenCalledWith({
      pull_number: 1,
      review_id: 21,
      message:
        "A human approval stands alone: the `risk: low` label was removed.",
    });
  });

  test("keeps its request for changes when github refuses to dismiss it", async () => {
    const { context, dismissReview } = createContext(
      [
        { id: 21, user: botUser, state: "CHANGES_REQUESTED" },
        {
          id: 22,
          user: humanUser,
          state: "APPROVED",
          author_association: "MEMBER",
        },
      ],
      [],
    );
    dismissReview.mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403 }),
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe(null);
    expect(context.log.error).toHaveBeenCalled();
  });

  test("requests changes when github refuses to dismiss its approval", async () => {
    const { context, createReview, dismissReview } = createContext(
      [
        { id: 21, user: botUser, state: "APPROVED" },
        {
          id: 22,
          user: humanUser,
          state: "APPROVED",
          author_association: "MEMBER",
        },
      ],
      [],
    );
    dismissReview.mockRejectedValue(
      Object.assign(new Error("Forbidden"), { status: 403 }),
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe("REQUEST_CHANGES");
    expect(createReview).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "REQUEST_CHANGES",
        commit_id: "head",
      }),
    );
  });

  test("keeps waiting when a member without write access approves", async () => {
    const { context, createReview } = createContext(
      [
        { user: botUser, state: "CHANGES_REQUESTED" },
        { user: humanUser, state: "APPROVED", author_association: "MEMBER" },
      ],
      [],
      [],
      { human: "read" },
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe(null);
    expect(createReview).not.toHaveBeenCalled();
  });

  test("keeps waiting when someone who cannot write to the repository approves", async () => {
    const { context, createReview } = createContext(
      [
        { user: botUser, state: "CHANGES_REQUESTED" },
        {
          user: humanUser,
          state: "APPROVED",
          author_association: "CONTRIBUTOR",
        },
      ],
      [],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe(null);
    expect(createReview).not.toHaveBeenCalled();
  });

  test("does nothing on a pull request it never reviewed", async () => {
    const { context, createReview } = createContext([], []);
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe(null);
    expect(createReview).not.toHaveBeenCalled();
  });

  test("requests changes once a person pushes on a renovate pull request", async () => {
    const { context, createReview } = createContext(reviews, [
      renovateUser,
      humanUser,
    ]);
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([autoApproveLabel.name]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe("REQUEST_CHANGES");
    expect(createReview).toHaveBeenCalledWith({
      event: "REQUEST_CHANGES",
      commit_id: "head",
      body: "Waiting for another human review: commits not made by a bot were pushed.",
    });
  });

  describe("with approveOnLabel restricted to teams", () => {
    const devUser = { id: 4, login: "dev", type: "User" };
    const opsUser = { id: 5, login: "ops", type: "User" };
    const devsTeam = { id: 40, name: "devs" };
    const opsTeam = { id: 50, name: "ops" };
    const teamIdsByUserId: Record<number, number[]> = {
      [devUser.id]: [devsTeam.id],
      [opsUser.id]: [opsTeam.id],
    };
    const repoContextWithTeam = {
      ...repoContext,
      options: {
        ...defaultAccountOptions,
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [aquastats],
            commitAuthorsTeams: [devsTeam, opsTeam],
          },
        ],
      },
      getGithubTeamIdsForUser: (userId: number) =>
        teamIdsByUserId[userId] ?? [],
    } as unknown as RepoContext;

    test("approves on label a pull request made of commits of the teams and of this bot", async () => {
      const { context, createReview } = createContext(
        [],
        [devUser, opsUser, botUser],
        [
          createHeadRefActivity("push", botUser),
          createHeadRefActivity("push", opsUser, "previous"),
          createHeadRefActivity("branch_creation", devUser, "previous"),
        ],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
          canStartApproving: true,
        }),
      ).resolves.toBe("APPROVE");
      expect(createReview).toHaveBeenCalledWith({
        event: "APPROVE",
        commit_id: "head",
      });
    });

    describe("with a rule per team", () => {
      const repoContextWithRulePerTeam = {
        ...repoContextWithTeam,
        options: {
          ...defaultAccountOptions,
          approveOnLabel: [
            {
              labelNames: ["risk: low"],
              repositories: [aquastats],
              commitAuthorsTeams: [devsTeam],
            },
            {
              labelNames: ["risk: low", "risk: none"],
              repositories: [aquastats],
              commitAuthorsTeams: [opsTeam],
            },
          ],
        },
      } as unknown as RepoContext;

      test("approves on label once one rule holds", async () => {
        const { context, createReview } = createContext(
          [],
          [opsUser],
          [createHeadRefActivity("branch_creation", opsUser)],
        );
        await expect(
          syncAutoApproval({
            pullRequest: createPullRequest(["risk: low"], opsUser),
            context,
            ...createPersistence(),
            repoContext: repoContextWithRulePerTeam,
            canStartApproving: true,
          }),
        ).resolves.toBe("APPROVE");
        expect(createReview).toHaveBeenCalledWith({
          event: "APPROVE",
          commit_id: "head",
        });
      });

      test("does not mix the teams of two rules", async () => {
        const { context, createReview } = createContext(
          reviews,
          [devUser, opsUser],
          [createHeadRefActivity("branch_creation", devUser)],
        );
        await expect(
          syncAutoApproval({
            pullRequest: createPullRequest(["risk: low"], devUser),
            context,
            ...createPersistence(),
            repoContext: repoContextWithRulePerTeam,
          }),
        ).resolves.toBe("REQUEST_CHANGES");
        expect(createReview).toHaveBeenCalledWith({
          event: "REQUEST_CHANGES",
          commit_id: "head",
          body: "Waiting for another human review: commits not made by a member of the `devs` team were pushed.",
        });
      });

      test("checks only the rules of the labels on the pull request", async () => {
        const { context, createReview } = createContext(
          [],
          [devUser],
          [createHeadRefActivity("branch_creation", devUser)],
        );
        await expect(
          syncAutoApproval({
            pullRequest: createPullRequest(["risk: none"], devUser),
            context,
            ...createPersistence(),
            repoContext: repoContextWithRulePerTeam,
            canStartApproving: true,
          }),
        ).resolves.toBe(null);
        expect(createReview).not.toHaveBeenCalled();
      });
    });

    test("does not approve on label a pull request with a commit of someone outside the team", async () => {
      const { context, createReview } = createContext([], [devUser, humanUser]);
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
          canStartApproving: true,
        }),
      ).resolves.toBe(null);
      expect(createReview).not.toHaveBeenCalled();
    });

    test("does not approve on label the commits of an account that took the login of a team member", async () => {
      const loginTaker = { ...devUser, id: 40 };
      const { context, createReview } = createContext(
        [],
        [loginTaker],
        [createHeadRefActivity("branch_creation", loginTaker)],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"], loginTaker),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
          canStartApproving: true,
        }),
      ).resolves.toBe(null);
      expect(createReview).not.toHaveBeenCalled();
    });

    test("requests changes once someone outside the team pushes", async () => {
      const { context, createReview } = createContext(reviews, [
        devUser,
        humanUser,
      ]);
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: "Waiting for another human review: commits not made by a member of the `devs` or `ops` team were pushed.",
      });
    });

    test("requests changes once someone outside the team pushes commits authored as a member", async () => {
      const { context, createReview } = createContext(
        reviews,
        [devUser],
        [
          createHeadRefActivity("push", humanUser),
          createHeadRefActivity("branch_creation", devUser, "previous"),
        ],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"], devUser),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: "Waiting for another human review: the branch was pushed by someone other than a member of the `devs` or `ops` team.",
      });
    });

    test("does not approve on label a branch created by someone outside the team", async () => {
      const { context, createReview } = createContext(
        [],
        [devUser],
        [createHeadRefActivity("branch_creation", humanUser)],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"], devUser),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
          canStartApproving: true,
        }),
      ).resolves.toBe(null);
      expect(createReview).not.toHaveBeenCalled();
    });

    test("requests changes once a commit without a GitHub author is pushed", async () => {
      const { context } = createContext(reviews, [devUser, null]);
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          ...createPersistence(),
          repoContext: repoContextWithTeam,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
    });
  });

  test.each([
    {
      name: "approves a renovate pull request only renovate pushed to",
      pusher: renovateUser,
      expected: "APPROVE",
    },
    {
      name: "does not approve a renovate pull request someone else pushed to",
      pusher: humanUser,
      expected: null,
    },
  ])(
    "$name once renovate adds the auto-approve label",
    async ({ pusher, expected }) => {
      const { context } = createContext(
        [],
        [renovateUser],
        [createHeadRefActivity("branch_creation", pusher)],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest([autoApproveLabel.name]),
          context,
          ...createPersistence(),
          repoContext,
          canStartApproving: true,
        }),
      ).resolves.toBe(expected);
    },
  );

  test("approves a pull request of an account listed in botUsers only it pushed to", async () => {
    const machineUser = { id: 9, login: "machine", type: "User" };
    const { context } = createContext(
      [],
      [machineUser],
      [createHeadRefActivity("branch_creation", machineUser)],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([autoApproveLabel.name], machineUser),
        context,
        ...createPersistence(),
        repoContext: {
          ...repoContext,
          options: {
            ...repoContext.options,
            botUsers: [{ id: machineUser.id, login: "machine" }],
          },
        },
        canStartApproving: true,
      }),
    ).resolves.toBe("APPROVE");
  });

  test("approves again a renovate pull request rebased without new commits", async () => {
    const { context } = createContext(
      [{ user: botUser, state: "DISMISSED" }],
      [renovateUser],
      [createHeadRefActivity("force_push", renovateUser)],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([autoApproveLabel.name]),
        context,
        ...createPersistence(),
        repoContext,
      }),
    ).resolves.toBe("APPROVE");
  });

  test.each([
    {
      name: "pushed by another bot, such as a workflow of a writer",
      pullRequestUser: renovateUser,
      headRefActivities: [
        createHeadRefActivity("push", {
          id: 7,
          login: "github-actions[bot]",
          type: "Bot",
        }),
        createHeadRefActivity("branch_creation", renovateUser, "previous"),
      ],
      reason: "the branch was pushed by someone other than `renovate[bot]`",
    },
    {
      name: "opened by a person",
      pullRequestUser: humanUser,
      headRefActivities: [createHeadRefActivity("force_push", renovateUser)],
      reason: "the pull request was not opened by a bot the label approves",
    },
    {
      name: "opened by an account whose login ends in -bot",
      pullRequestUser: suffixBotUser,
      headRefActivities: [createHeadRefActivity("force_push", suffixBotUser)],
      reason: "the pull request was not opened by a bot the label approves",
    },
    {
      name: "opened by a workflow",
      pullRequestUser: githubActionsUser,
      headRefActivities: [
        createHeadRefActivity("force_push", githubActionsUser),
      ],
      reason: "the pull request was not opened by a bot the label approves",
    },
    {
      name: "whose pushes cannot be read",
      pullRequestUser: renovateUser,
      headRefActivities: new Error("api down"),
      reason: "the pushes to the branch could not be checked",
    },
  ])(
    "requests changes on a pull request of commits authored as renovate $name",
    async ({ pullRequestUser, headRefActivities, reason }) => {
      const { context, createReview } = createContext(
        reviews,
        [renovateUser],
        headRefActivities,
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(
            [autoApproveLabel.name],
            pullRequestUser,
          ),
          context,
          ...createPersistence(),
          repoContext,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: `Waiting for another human review: ${reason}.`,
      });
    },
  );

  describe("with the autoApproveLabel option", () => {
    const repoContextWithConfig = {
      ...repoContext,
      options: {
        ...defaultAccountOptions,
        autoApproveLabel: autoApproveOption,
      },
    } as unknown as RepoContext;

    const renovateCommit = {
      author: renovateUser,
      committer: { login: "web-flow" },
      commit: { verification: { verified: true } },
      parents: [{ sha: "base" }],
    };

    const basePackageJson = {
      name: "lib",
      peerDependencies: { react: "^19.0.0" },
      devDependencies: { react: "^19.0.0", vitest: "^4.1.0" },
    };

    interface CheckedContextOptions {
      reviews?: FakeReview[];
      commits?: unknown[];
      files?: { filename: string; status: string }[];
      headPackageJson?: Record<string, unknown>;
      headRefActivities?: unknown[];
    }

    const createCheckedContext = ({
      reviews: contextReviews = [],
      commits = [renovateCommit],
      files = [
        { filename: "package.json", status: "modified" },
        { filename: "pnpm-lock.yaml", status: "modified" },
      ],
      headPackageJson = {
        ...basePackageJson,
        devDependencies: { react: "^19.0.0", vitest: "^4.1.1" },
      },
      headRefActivities = [
        createHeadRefActivity("branch_creation", renovateUser),
      ],
    }: CheckedContextOptions) => {
      const listReviews = vi.fn();
      const createReview = vi.fn();
      const compareCommitsWithBasehead = vi.fn(() =>
        Promise.resolve({
          data: {
            commits,
            total_commits: commits.length,
            files,
            merge_base_commit: { sha: "merge-base" },
          },
        }),
      );
      const listActivities = vi.fn(() =>
        Promise.resolve({ data: headRefActivities }),
      );
      const packageJsonsByRef: Record<string, unknown> = {
        "merge-base": basePackageJson,
        head: headPackageJson,
      };
      const context = {
        repo: <T>(params: T) => params,
        pullRequest: <T>(params: T) => params,
        log: { error: vi.fn() },
        octokit: {
          rest: {
            pulls: { listReviews, createReview },
            repos: {
              compareCommitsWithBasehead,
              listActivities,
              getContent: ({ ref }: { ref: string }) =>
                Promise.resolve({
                  data: {
                    type: "file",
                    content: Buffer.from(
                      JSON.stringify(packageJsonsByRef[ref]),
                    ).toString("base64"),
                  },
                }),
            },
            git: {
              getTree: () =>
                Promise.resolve({
                  data: {
                    truncated: false,
                    tree: [
                      { path: "package.json", type: "blob" },
                      { path: "pnpm-lock.yaml", type: "blob" },
                    ],
                  },
                }),
            },
          },
          paginate: (
            _method: unknown,
            _params: unknown,
            mapFn: (res: { data: unknown[] }) => unknown,
          ) =>
            Promise.resolve(
              mapFn({
                data: contextReviews.map((review) => ({
                  ...review,
                  submitted_at: "2026-12-01T00:00:00Z",
                })),
              }),
            ),
        },
      };
      return {
        context: context as any,
        createReview,
        compareCommitsWithBasehead,
        listActivities,
      };
    };

    const createRenovatePullRequest = (user = renovateUser, baseRef = "main") =>
      ({
        ...createPullRequest([autoApproveLabel.name]),
        user,
        head: {
          sha: "head",
          ref: "renovate/vitest",
          repo: { full_name: "org/aquastats" },
        },
        base: {
          sha: "base",
          ref: baseRef,
          repo: { full_name: "org/aquastats", default_branch: "main" },
        },
      }) as unknown as PullRequestWithDecentData;

    test("approves a devDependency bumped within its major and records the head it checked", async () => {
      const { context, createReview, listActivities } = createCheckedContext(
        {},
      );
      const persistence = createPersistence();
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(),
          context,
          ...persistence,
          repoContext: repoContextWithConfig,
          canStartApproving: true,
        }),
      ).resolves.toBe("APPROVE");
      expect(createReview).toHaveBeenCalledWith({
        event: "APPROVE",
        commit_id: "head",
      });
      expect(listActivities).toHaveBeenCalledWith({
        ref: "refs/heads/renovate/vitest",
        per_page: 100,
      });
      expect(persistence.partialUpdateOne).toHaveBeenCalledWith(
        persistence.reviewflowPrContext.reviewflowPr,
        {
          $set: {
            autoApprovedHeadSha: "head",
            autoApprovedOption: hashAutoApproveLabelOption(autoApproveOption),
          },
        },
      );
    });

    test("does not check again the head it already approved", async () => {
      const { context, compareCommitsWithBasehead } = createCheckedContext({
        reviews,
      });
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(),
          context,
          ...createPersistence(
            "head",
            hashAutoApproveLabelOption(autoApproveOption),
          ),
          repoContext: repoContextWithConfig,
        }),
      ).resolves.toBe(null);
      expect(compareCommitsWithBasehead).not.toHaveBeenCalled();
    });

    test.each([
      {
        name: "a commit authored as another bot",
        options: {
          commits: [
            renovateCommit,
            { ...renovateCommit, author: { login: "github-actions[bot]" } },
          ],
        },
        reason: "a commit not authored by `renovate[bot]` was pushed",
      },
      {
        name: "an unsigned commit",
        options: {
          commits: [
            {
              ...renovateCommit,
              commit: { verification: { verified: false } },
            },
          ],
        },
        reason: "a commit not signed by GitHub was pushed",
      },
      {
        name: "a commit bearing the name of this bot that is not a merge",
        options: {
          commits: [renovateCommit, { ...renovateCommit, author: botUser }],
        },
        reason: "a commit of this bot that is not a merge was pushed",
      },
      {
        name: "a second commit of renovate",
        options: { commits: [renovateCommit, renovateCommit] },
        reason: "more than one commit authored by `renovate[bot]` was pushed",
      },
      {
        name: "a squash commit of renovate someone else force-pushed",
        options: {
          headRefActivities: [createHeadRefActivity("force_push", humanUser)],
        },
        reason: "the branch was pushed by someone other than `renovate[bot]`",
      },
      {
        name: "a file outside the allowed ones",
        options: {
          files: [{ filename: ".github/workflows/ci.yml", status: "modified" }],
        },
        reason:
          "`.github/workflows/ci.yml` is not among the files allowed to change",
      },
      {
        name: "a peer dependency moved",
        options: {
          headPackageJson: {
            ...basePackageJson,
            peerDependencies: { react: "^19.1.0" },
            devDependencies: { react: "^19.1.0", vitest: "^4.1.0" },
          },
        },
        reason: "`package.json` changes `peerDependencies`",
      },
      {
        name: "a devDependency that is also a peer dependency",
        options: {
          headPackageJson: {
            ...basePackageJson,
            devDependencies: { react: "^19.1.0", vitest: "^4.1.0" },
          },
        },
        reason: "`react` is also a runtime or peer dependency",
      },
    ])("requests changes on $name", async ({ options, reason }) => {
      const { context, createReview } = createCheckedContext({
        ...options,
        reviews,
      });
      const persistence = createPersistence("previous-head");
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(),
          context,
          ...persistence,
          repoContext: repoContextWithConfig,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: `Waiting for another human review: ${reason}.`,
      });
      expect(persistence.partialUpdateOne).toHaveBeenCalledWith(
        persistence.reviewflowPrContext.reviewflowPr,
        { $unset: { autoApprovedHeadSha: true, autoApprovedOption: true } },
      );
    });

    test("requests changes on the head it approved once the pull request targets another branch", async () => {
      const { context, createReview } = createCheckedContext({ reviews });
      const persistence = createPersistence("head");
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(renovateUser, "release"),
          context,
          ...persistence,
          repoContext: repoContextWithConfig,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: "Waiting for another human review: the pull request does not target the default branch.",
      });
      expect(persistence.partialUpdateOne).toHaveBeenCalledWith(
        persistence.reviewflowPrContext.reviewflowPr,
        { $unset: { autoApprovedHeadSha: true, autoApprovedOption: true } },
      );
    });

    test("requests changes on a branch pushed by another of the authors than the one of the pull request", async () => {
      const otherBotUser = { id: 6, login: "other[bot]", type: "Bot" };
      const { context, createReview } = createCheckedContext({
        reviews,
        headRefActivities: [createHeadRefActivity("force_push", otherBotUser)],
      });
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(),
          context,
          ...createPersistence(),
          repoContext: {
            ...repoContextWithConfig,
            options: {
              ...defaultAccountOptions,
              autoApproveLabel: { authors: [renovateUser, otherBotUser] },
            },
          },
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        commit_id: "head",
        body: "Waiting for another human review: the branch was pushed by someone other than `renovate[bot]`.",
      });
    });

    test("does not approve a pull request opened by someone else", async () => {
      const { context, createReview } = createCheckedContext({});
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest(humanUser),
          context,
          ...createPersistence(),
          repoContext: repoContextWithConfig,
          canStartApproving: true,
        }),
      ).resolves.toBe(null);
      expect(createReview).not.toHaveBeenCalled();
    });

    test("does not approve a pull request opened by an account that took the login of an author", async () => {
      const { context, createReview } = createCheckedContext({});
      await expect(
        syncAutoApproval({
          pullRequest: createRenovatePullRequest({
            ...renovateUser,
            id: 99,
          }),
          context,
          ...createPersistence(),
          repoContext: repoContextWithConfig,
          canStartApproving: true,
        }),
      ).resolves.toBe(null);
      expect(createReview).not.toHaveBeenCalled();
    });
  });
});
