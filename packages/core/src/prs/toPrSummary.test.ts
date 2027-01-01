import { describe, expect, it } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { defaultPrAccountOptions } from "../prAccountOptions.ts";
import type { PrSummaryViewer } from "./toPrSummary.ts";
import { toPrSummary, toPrSummaryWithoutAutoMerge } from "./toPrSummary.ts";

const summarize = (
  pr: ReviewflowPr,
): ReturnType<typeof toPrSummaryWithoutAutoMerge> =>
  toPrSummaryWithoutAutoMerge(pr, []);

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
    expect(summarize(buildPr()).checks).toEqual({
      conclusion: "unknown",
      runningCount: 0,
      failedNames: [],
      failedChecksAndStatuses: [],
    });
  });

  it("names the failed checks and statuses", () => {
    const summary = summarize(
      buildPr({
        checksConclusion: {
          a: {
            name: "build",
            conclusion: "failure",
            details_url: "https://ci.example.com/build",
          },
          b: { name: "test", conclusion: "success" },
          c: { name: "e2e", conclusion: "timed_out" },
        },
        statusesConclusion: {
          d: {
            context: "netlify",
            state: "error",
            target_url: "https://ci.example.com/netlify",
          },
        },
      }),
    );

    expect(summary.checks).toEqual({
      conclusion: "failed",
      runningCount: 0,
      failedNames: ["build", "e2e", "netlify"],
      failedChecksAndStatuses: [
        { name: "build", url: "https://ci.example.com/build" },
        { name: "e2e", url: null },
        { name: "netlify", url: "https://ci.example.com/netlify" },
      ],
    });
  });

  it("counts the running checks and statuses when nothing failed", () => {
    const summary = summarize(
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
      failedChecksAndStatuses: [],
    });
  });

  it("ignores held checks and statuses, failed or pending", () => {
    const summary = summarize(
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
      failedChecksAndStatuses: [],
    });
  });

  it("ignores the checks the account allows to fail", () => {
    const summary = toPrSummaryWithoutAutoMerge(
      buildPr({
        checksConclusion: {
          a: { name: "build", conclusion: "failure" },
        },
        statusesConclusion: {
          b: { context: "SonarCloud Code Analysis", state: "failure" },
          c: { context: "codecov/project", state: "failure" },
        },
      }),
      ["codecov/*", "SonarCloud Code Analysis"],
    );

    expect(summary.checks).toEqual({
      conclusion: "failed",
      runningCount: 0,
      failedNames: ["build"],
      failedChecksAndStatuses: [{ name: "build", url: null }],
    });
  });

  it("passes once every check and status settled without failure", () => {
    const summary = summarize(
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

    expect(summarize(pr).lintFailed).toBe(true);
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

    expect(summarize(pr).lintFailed).toBe(false);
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

    expect(summarize(pr).changes).toEqual({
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

    expect(summarize(pr).changes?.commits).toBeNull();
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

    const summary = summarize(pr);
    expect(summary.approvedBy).toEqual([{ id: 1, login: "dan" }]);
    expect(summary.changesRequestedBy).toEqual([
      { id: 2, login: "erin" },
      { id: 3, login: "frank" },
    ]);
  });

  /** a review asked of someone who already reviewed is a different ask */
  it("tells a first review request apart from one asked again", () => {
    const summary = summarize(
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
    const summary = summarize(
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
    const summary = summarize(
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
            summary: "[GEN-1234](https://www.notion.so/reviewflow/GEN-1234)",
            url: "https://www.notion.so/reviewflow/GEN-1234",
          },
        },
      ],
    });

    expect(summarize(pr).statusLinks).toEqual([
      {
        name: "notion-ticket",
        label: "GEN-1234",
        url: "https://www.notion.so/reviewflow/GEN-1234",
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

    expect(summarize(pr).statusLinks).toEqual([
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

    expect(summarize(pr).statusLinks).toEqual([]);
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

    expect(summarize(withNullUrl).statusLinks).toEqual([]);
    expect(summarize(withEmptyUrl).statusLinks).toEqual([]);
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

    expect(summarize(pr).statusLinks).toEqual([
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
    expect(summarize(buildPr()).unresolvedThreads).toBeNull();
  });

  it("is the number of stored threads, 0 when none is open", () => {
    expect(
      summarize(buildPr({ unresolvedThreads: [] })).unresolvedThreads,
    ).toBe(0);
    expect(
      summarize(buildPr({ unresolvedThreads: [thread, thread] }))
        .unresolvedThreads,
    ).toBe(2);
  });
});

describe("toPrSummary canEnableAutoMerge", () => {
  const label = ":soon: automerge";
  const ready: Partial<ReviewflowPr> = {
    autoMergeCommitMessage: { title: "feat: something (#42)", body: "" },
  };

  it("is true once reviewflow wrote the commit message and no automerge is on", () => {
    expect(
      toPrSummary(buildPr(ready), {
        automergeLabel: label,
        skipCiLabel: null,
        checksAllowedToFail: [],
        autoMergeApproverIds: null,
        botUsers: [],
      }).canEnableAutoMerge,
    ).toBe(true);
  });

  it("is false while the automerge label says one is requested or set", () => {
    expect(
      toPrSummary(buildPr({ ...ready, labels: [{ id: 7, name: label }] }), {
        automergeLabel: label,
        skipCiLabel: null,
        checksAllowedToFail: [],
        autoMergeApproverIds: null,
        botUsers: [],
      }).canEnableAutoMerge,
    ).toBe(false);
  });

  it("is false without the commit message, on a draft or a closed pull request", () => {
    for (const overrides of [
      { autoMergeCommitMessage: undefined },
      { isDraft: true },
      { isClosed: true },
    ]) {
      expect(
        toPrSummary(buildPr({ ...ready, ...overrides }), {
          automergeLabel: label,
          skipCiLabel: null,
          checksAllowedToFail: [],
          autoMergeApproverIds: null,
          botUsers: [],
        }).canEnableAutoMerge,
      ).toBe(false);
    }
  });

  it("is false for an account without automerge label", () => {
    expect(
      toPrSummary(buildPr(ready), {
        automergeLabel: null,
        skipCiLabel: null,
        checksAllowedToFail: [],
        autoMergeApproverIds: null,
        botUsers: [],
      }).canEnableAutoMerge,
    ).toBe(false);
  });
});

describe("toPrSummary autoMergeSkipCi", () => {
  const skipCiLabel = ":vertical_traffic_light: skip-ci";
  const skipCiOf = (
    overrides: Partial<ReviewflowPr>,
    label: string | null = skipCiLabel,
  ) =>
    toPrSummary(buildPr(overrides), {
      automergeLabel: ":soon: automerge",
      skipCiLabel: label,
      checksAllowedToFail: [],
      autoMergeApproverIds: null,
      botUsers: [],
    }).autoMergeSkipCi;

  it("is on once the label is on the pull request, available before", () => {
    expect(skipCiOf({})).toBe("available");
    expect(skipCiOf({ labels: [{ id: 8, name: skipCiLabel }] })).toBe("on");
  });

  it("is null for an account without skip-ci label", () => {
    expect(skipCiOf({}, null)).toBeNull();
  });
});

describe("toPrSummary isReadyToMerge", () => {
  const label = ":soon: automerge";
  const isReady = (overrides: Partial<ReviewflowPr> = {}) =>
    toPrSummary(
      buildPr({
        reviews: {
          approved: [{ id: 1, login: "dan" }],
          changesRequested: [],
          commented: [],
          dismissed: [],
          reviewRequested: [],
          teamReviewRequested: [],
        },
        ...overrides,
      }),
      {
        automergeLabel: label,
        skipCiLabel: null,
        checksAllowedToFail: [],
        autoMergeApproverIds: null,
        botUsers: [],
      },
    ).isReadyToMerge;

  it("is true once approved, until the account's automerge label is added", () => {
    expect(isReady()).toBe(true);
    expect(isReady({ labels: [{ id: 7, name: label }] })).toBe(false);
  });
});

describe("toPrSummary reviewersToAskAgain", () => {
  it("lists the people to ask again, without the account's bots", () => {
    const requesters = [
      { id: 1, login: "erin", type: "User" },
      { id: 2, login: "lint-bot", type: "User" },
      { id: 3, login: "robot", type: "User" },
    ];
    const { reviewersToAskAgain } = toPrSummary(
      buildPr({
        reviews: {
          approved: [],
          changesRequested: requesters,
          commented: [],
          dismissed: [],
          reviewRequested: [],
          teamReviewRequested: [],
          reviewed: requesters.map((requester) => ({
            ...requester,
            endedAt: new Date("2026-02-01T09:00:00Z"),
          })),
        },
        lastPushes: [{ userId: 4, at: new Date("2026-02-01T10:00:00Z") }],
      }),
      {
        automergeLabel: null,
        skipCiLabel: null,
        checksAllowedToFail: [],
        autoMergeApproverIds: null,
        botUsers: [{ id: 3, login: "robot" }],
      },
    );

    expect(reviewersToAskAgain).toEqual([{ id: 1, login: "erin" }]);
  });
});

describe("toPrSummary review asked from the viewer", () => {
  const web = { id: 100, name: "web" };
  const jane = { id: 42, login: "jane" };
  const decidedAt = new Date("2026-02-01T09:00:00Z");
  const requestOf = (
    reviews: Partial<ReviewflowPr["reviews"]>,
    viewer?: PrSummaryViewer,
  ) => {
    const { viewerReviewProgress, viewerCanDecline } = toPrSummary(
      buildPr({ reviews: reviews as ReviewflowPr["reviews"] }),
      defaultPrAccountOptions,
      viewer,
    );
    return { viewerReviewProgress, viewerCanDecline };
  };

  it("can be declined when asked by name", () => {
    expect(
      requestOf({ reviewRequested: [jane] }, { id: 42, teamIds: [100] }),
    ).toEqual({ viewerReviewProgress: "none", viewerCanDecline: true });
  });

  it("cannot be declined when asked through one of their teams too", () => {
    const reviews = { reviewRequested: [jane], teamReviewRequested: [web] };

    expect(
      requestOf(reviews, { id: 42, teamIds: [100] }).viewerCanDecline,
    ).toBe(false);
    expect(
      requestOf(reviews, { id: 42, teamIds: [101] }).viewerCanDecline,
    ).toBe(true);
  });

  it("tells who decided before, asked through their team or not", () => {
    expect(
      requestOf(
        {
          teamReviewRequested: [web],
          reviewed: [{ ...jane, endedAt: decidedAt }],
        },
        { id: 42, teamIds: [100] },
      ),
    ).toEqual({ viewerReviewProgress: "decided", viewerCanDecline: false });
  });

  it("is not told when nobody reads it", () => {
    expect(requestOf({ reviewRequested: [jane] })).toEqual({
      viewerReviewProgress: undefined,
      viewerCanDecline: undefined,
    });
  });
});
