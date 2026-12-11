import { beforeEach, describe, expect, test, vi } from "vitest";
import type { RepoContext } from "../../../context/repoContext.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import { syncAutoApproval } from "./syncAutoApproval.ts";

const botUser = { id: 1, login: "reviewflow-dev[bot]", type: "Bot" };
const renovateUser = { id: 2, login: "renovate[bot]", type: "Bot" };
const humanUser = { id: 3, login: "human", type: "User" };
const autoApproveLabel = { id: 10, name: ":white_check_mark: bot approval" };

interface FakeReview {
  user: typeof botUser;
  state: string;
  author_association?: string;
}

const createContext = (reviews: FakeReview[], commitAuthors: unknown[]) => {
  const listReviews = vi.fn();
  const listCommits = vi.fn();
  const createReview = vi.fn();
  const context = {
    repo: <T>(params: T) => params,
    pullRequest: <T>(params: T) => params,
    octokit: {
      rest: { pulls: { listReviews, listCommits, createReview } },
      paginate: (
        method: unknown,
        params: unknown,
        mapFn: (res: { data: unknown[] }) => unknown,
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
  return { context: context as any, createReview };
};

const repoContext = {
  config: {
    approveOnLabel: {
      labelNames: ["risk: low"],
      repositoryNames: ["aquastats"],
    },
  },
  repoEmbed: { name: "aquastats" },
  labels: { "review/auto-approve": autoApproveLabel },
} as unknown as RepoContext;

const createPullRequest = (labelNames: string[]) =>
  ({
    number: 1,
    state: "open",
    labels: labelNames.map((name) => ({ name })),
    head: { repo: { full_name: "org/aquastats" } },
    base: { repo: { full_name: "org/aquastats" } },
    requested_reviewers: [],
    requested_teams: [],
  }) as unknown as PullRequestWithDecentData;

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
        repoContext,
      }),
    ).resolves.toBe("REQUEST_CHANGES");
    expect(createReview).toHaveBeenCalledWith({
      event: "REQUEST_CHANGES",
      body: "Waiting for another human review: the `risk: low` label was removed.",
    });
  });

  test("approves again once a member approves", async () => {
    const { context, createReview } = createContext(
      [
        { user: botUser, state: "CHANGES_REQUESTED" },
        { user: humanUser, state: "APPROVED", author_association: "MEMBER" },
      ],
      [],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([]),
        context,
        repoContext,
      }),
    ).resolves.toBe("APPROVE");
    expect(createReview).toHaveBeenCalledWith({ event: "APPROVE" });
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
        repoContext,
      }),
    ).resolves.toBe("REQUEST_CHANGES");
    expect(createReview).toHaveBeenCalledWith({
      event: "REQUEST_CHANGES",
      body: "Waiting for another human review: commits not made by a bot were pushed.",
    });
  });

  describe("with approveOnLabel restricted to teams", () => {
    const devUser = { id: 4, login: "dev", type: "User" };
    const opsUser = { id: 5, login: "ops", type: "User" };
    const teamsByLogin: Record<string, string[]> = {
      dev: ["devs"],
      ops: ["ops"],
    };
    const repoContextWithTeam = {
      ...repoContext,
      config: {
        approveOnLabel: {
          labelNames: ["risk: low"],
          repositoryNames: ["aquastats"],
          commitAuthorsTeams: ["devs", "ops"],
        },
      },
      getTeamsForLogin: (login: string) => teamsByLogin[login] ?? [],
    } as unknown as RepoContext;

    test("approves on label a pull request made of commits of the teams and of this bot", async () => {
      const { context, createReview } = createContext(
        [],
        [devUser, opsUser, botUser],
      );
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          repoContext: repoContextWithTeam,
          canStartApproving: true,
        }),
      ).resolves.toBe("APPROVE");
      expect(createReview).toHaveBeenCalledWith({ event: "APPROVE" });
    });

    test("does not approve on label a pull request with a commit of someone outside the team", async () => {
      const { context, createReview } = createContext([], [devUser, humanUser]);
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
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
          repoContext: repoContextWithTeam,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
      expect(createReview).toHaveBeenCalledWith({
        event: "REQUEST_CHANGES",
        body: "Waiting for another human review: commits not made by a member of the `devs` or `ops` team were pushed.",
      });
    });

    test("requests changes once a commit without a GitHub author is pushed", async () => {
      const { context } = createContext(reviews, [devUser, null]);
      await expect(
        syncAutoApproval({
          pullRequest: createPullRequest(["risk: low"]),
          context,
          repoContext: repoContextWithTeam,
        }),
      ).resolves.toBe("REQUEST_CHANGES");
    });
  });

  test("approves again a renovate pull request rebased without new commits", async () => {
    const { context } = createContext(
      [{ user: botUser, state: "DISMISSED" }],
      [renovateUser],
    );
    await expect(
      syncAutoApproval({
        pullRequest: createPullRequest([autoApproveLabel.name]),
        context,
        repoContext,
      }),
    ).resolves.toBe("APPROVE");
  });
});
