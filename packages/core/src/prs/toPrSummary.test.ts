import { describe, expect, it } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { toPrSummary, toPrSummaryWithoutAutoMerge } from "./toPrSummary.ts";

const buildPr = (overrides: Partial<ReviewflowPr> = {}): ReviewflowPr =>
  ({
    _id: "pr-id",
    account: { id: 1, login: "org", type: "Organization" },
    repo: { id: 2, name: "repo" },
    pr: { number: 42 },
    title: "feat: something",
    isDraft: false,
    isClosed: false,
    reviews: {
      approved: [],
      changesRequested: [],
      commented: [],
      dismissed: [],
      reviewRequested: [],
      teamReviewRequested: [],
    },
    assignees: [],
    ...overrides,
  }) as unknown as ReviewflowPr;

describe("toPrSummary checks", () => {
  it("reports unknown when the pull request has no check nor status", () => {
    expect(toPrSummaryWithoutAutoMerge(buildPr()).checks).toEqual({
      conclusion: "unknown",
      runningCount: 0,
      failedNames: [],
    });
  });

  it("names the failed checks and statuses", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        checksConclusion: {
          a: { name: "build", conclusion: "failure" },
          b: { name: "test", conclusion: "success" },
          c: { name: "e2e", conclusion: "timed_out" },
        },
        statusesConclusion: {
          d: { context: "netlify", state: "error" },
        },
      }),
    );

    expect(summary.checks).toEqual({
      conclusion: "failed",
      runningCount: 0,
      failedNames: ["build", "e2e", "netlify"],
    });
  });

  it("counts the running checks and statuses when nothing failed", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        checksConclusion: {
          a: { name: "build", conclusion: null },
          b: { name: "test", conclusion: "success" },
        },
        statusesConclusion: {
          c: { context: "netlify", state: "pending" },
        },
      }),
    );

    expect(summary.checks).toEqual({
      conclusion: "in-progress",
      runningCount: 2,
      failedNames: [],
    });
  });

  it("ignores held checks and statuses, failed or pending", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        checksConclusion: {
          a: { name: "ci/hold-deploy", conclusion: "failure" },
          b: { name: "ci/hold-e2e", conclusion: null },
        },
        statusesConclusion: {
          c: { context: "ci/hold-preview", state: "error" },
          d: { context: "codecov/patch", state: "pending" },
        },
      }),
    );

    expect(summary.checks).toEqual({
      conclusion: "passed",
      runningCount: 0,
      failedNames: [],
    });
  });

  it("ignores the checks the account config allows to fail", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        account: { id: 14_105_587, login: "ornikar", type: "Organization" },
        checksConclusion: {
          a: { name: "build", conclusion: "failure" },
        },
        statusesConclusion: {
          b: { context: "SonarCloud Code Analysis", state: "failure" },
          c: { context: "codecov/project", state: "failure" },
        },
      }),
    );

    expect(summary.checks).toEqual({
      conclusion: "failed",
      runningCount: 0,
      failedNames: ["build"],
    });
  });

  it("passes once every check and status settled without failure", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        checksConclusion: {
          a: { name: "build", conclusion: "success" },
          b: { name: "flaky", conclusion: "skipped" },
        },
        statusesConclusion: {
          c: { context: "netlify", state: "success" },
        },
      }),
    );

    expect(summary.checks.conclusion).toBe("passed");
  });
});

describe("toPrSummary lint", () => {
  it("flags a failing reviewflow lint status", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: { type: "failure", title: "invalid title", summary: "" },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).lintFailed).toBe(true);
  });

  it("does not flag a successful lint status", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: { type: "success", title: "PR is valid", summary: "" },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).lintFailed).toBe(false);
  });
});

describe("toPrSummary changes", () => {
  it("forwards the changes information when reviewflow computed it", () => {
    const pr = buildPr({
      changesInformation: {
        changedFiles: 4,
        additions: 120,
        deletions: 30,
        commits: 3,
      },
    });

    expect(toPrSummaryWithoutAutoMerge(pr).changes).toEqual({
      changedFiles: 4,
      additions: 120,
      deletions: 30,
      commits: 3,
    });
  });

  it("answers null for the commits of a document stored before them", () => {
    const pr = buildPr({
      changesInformation: { changedFiles: 4, additions: 120, deletions: 30 },
    });

    expect(toPrSummaryWithoutAutoMerge(pr).changes?.commits).toBeNull();
  });
});

describe("toPrSummary reviews", () => {
  it("names the reviewers who requested changes", () => {
    const pr = buildPr({
      reviews: {
        approved: [{ id: 1, login: "dan" }],
        changesRequested: [
          { id: 2, login: "erin" },
          { id: 3, login: "frank" },
        ],
        commented: [],
        dismissed: [],
        reviewRequested: [],
        teamReviewRequested: [],
      },
    });

    const summary = toPrSummaryWithoutAutoMerge(pr);
    expect(summary.approvedBy).toEqual([{ id: 1, login: "dan" }]);
    expect(summary.changesRequestedBy).toEqual([
      { id: 2, login: "erin" },
      { id: 3, login: "frank" },
    ]);
  });

  /** a review asked of someone who already reviewed is a different ask */
  it("tells a first review request apart from one asked again", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        reviews: {
          approved: [],
          changesRequested: [],
          commented: [],
          dismissed: [],
          reviewRequested: [
            { id: 4, login: "grace" },
            { id: 5, login: "heidi" },
          ],
          teamReviewRequested: [],
          reviewed: [{ id: 5, login: "heidi" }],
        },
      }),
    );

    expect(summary.requestedReviewers).toEqual([{ id: 4, login: "grace" }]);
    expect(summary.reRequestedReviewers).toEqual([{ id: 5, login: "heidi" }]);
  });
});

describe("toPrSummary defaults", () => {
  /** older documents were stored before some of these fields existed */
  it("survives a pull request missing its reviews and assignees", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({ reviews: undefined, assignees: undefined }),
    );

    expect(summary.approvedBy).toEqual([]);
    expect(summary.changesRequestedBy).toEqual([]);
    expect(summary.requestedReviewers).toEqual([]);
    expect(summary.requestedTeams).toEqual([]);
    expect(summary.reRequestedReviewers).toEqual([]);
    expect(summary.assignees).toEqual([]);
  });

  it("survives reviews holding only some of its groups", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        reviews: { reviewRequested: [{ id: 1, login: "bob" }] } as any,
      }),
    );

    expect(summary.approvedBy).toEqual([]);
    expect(summary.requestedTeams).toEqual([]);
    expect(summary.requestedReviewers).toEqual([{ id: 1, login: "bob" }]);
  });
});

describe("toPrSummary status links", () => {
  it("labels a link from the markdown link its summary carries", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "notion-ticket",
          status: {
            type: "success",
            inBody: true,
            title: "✓ Notion ticket: GEN-1234",
            summary: "[GEN-1234](https://www.notion.so/elaxenergie/GEN-1234)",
            url: "https://www.notion.so/elaxenergie/GEN-1234",
          },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).statusLinks).toEqual([
      {
        name: "notion-ticket",
        label: "GEN-1234",
        url: "https://www.notion.so/elaxenergie/GEN-1234",
        type: "success",
      },
    ]);
  });

  it("falls back to the title when the summary is not a markdown link", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "some-rule",
          status: {
            type: "success",
            title: "✓ Deployed",
            summary: "the preview is up",
            url: "https://preview.example.com",
          },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).statusLinks).toEqual([
      {
        name: "some-rule",
        label: "✓ Deployed",
        url: "https://preview.example.com",
        type: "success",
      },
    ]);
  });

  it("ignores a status without a url", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: { type: "success", title: "✓ PR is valid", summary: "" },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).statusLinks).toEqual([]);
  });

  /**
   * The passing reviewflow lint is written with an explicit `url: undefined`,
   * which comes back from mongo as null rather than as a missing key.
   */
  it("ignores a status whose url came back empty", () => {
    const withNullUrl = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: {
            type: "success",
            title: "✓ PR is valid",
            summary: "",
            url: null as unknown as undefined,
          },
        },
      ],
    });
    const withEmptyUrl = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: {
            type: "success",
            title: "✓ PR is valid",
            summary: "",
            url: "",
          },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(withNullUrl).statusLinks).toEqual([]);
    expect(toPrSummaryWithoutAutoMerge(withEmptyUrl).statusLinks).toEqual([]);
  });

  it("carries the type through, so a failing link stays distinguishable", () => {
    const pr = buildPr({
      lintStatuses: [
        {
          name: "lint-pr",
          status: {
            type: "failure",
            inBody: true,
            title: "Title does not match conventional commit.",
            summary: "",
            url: "https://www.conventionalcommits.org/",
          },
        },
      ],
    });

    expect(toPrSummaryWithoutAutoMerge(pr).statusLinks).toEqual([
      {
        name: "lint-pr",
        label: "Title does not match conventional commit.",
        url: "https://www.conventionalcommits.org/",
        type: "failure",
      },
    ]);
  });
});

describe("toPrSummary unresolvedThreads", () => {
  const thread = {
    rootCommentId: 1,
    url: "https://github.com/org/repo/pull/42#discussion_r1",
    path: "src/a.ts",
    authorLogin: null,
    reviewId: null,
  };

  it("is null while the threads are unknown", () => {
    expect(toPrSummaryWithoutAutoMerge(buildPr()).unresolvedThreads).toBeNull();
  });

  it("is the number of stored threads, 0 when none is open", () => {
    expect(
      toPrSummaryWithoutAutoMerge(buildPr({ unresolvedThreads: [] }))
        .unresolvedThreads,
    ).toBe(0);
    expect(
      toPrSummaryWithoutAutoMerge(
        buildPr({ unresolvedThreads: [thread, thread] }),
      ).unresolvedThreads,
    ).toBe(2);
  });
});

describe("toPrSummary canEnableAutoMerge", () => {
  const label = ":soon: automerge";
  const ready: Partial<ReviewflowPr> = {
    autoMergeCommitMessage: { title: "feat: something (#42)", body: "" },
  };

  it("is true once reviewflow wrote the commit message and no automerge is on", () => {
    expect(toPrSummary(buildPr(ready), label).canEnableAutoMerge).toBe(true);
  });

  it("is false while the automerge label says one is requested or set", () => {
    expect(
      toPrSummary(
        buildPr({ ...ready, labels: [{ id: 7, name: label }] }),
        label,
      ).canEnableAutoMerge,
    ).toBe(false);
  });

  it("is false without the commit message, on a draft or a closed pull request", () => {
    for (const overrides of [
      { autoMergeCommitMessage: undefined },
      { isDraft: true },
      { isClosed: true },
    ]) {
      expect(
        toPrSummary(buildPr({ ...ready, ...overrides }), label)
          .canEnableAutoMerge,
      ).toBe(false);
    }
  });

  it("is false for an account without automerge label", () => {
    expect(toPrSummary(buildPr(ready), null).canEnableAutoMerge).toBe(false);
  });
});
