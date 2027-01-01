import { describe, expect, it } from "vitest";
import {
  createReviewflowClient,
  maxExtraPagesPerBucket,
  readPrDetail,
  reviewflowErrorCode,
} from "./client.ts";

interface Call {
  url: string;
  method: string;
  authorization: string | null;
  body: unknown;
}

/** Answers by path; records every call, so a test can count requests. */
const fakeFetch = (
  answer: (path: string, body: unknown) => Response,
): { fetch: typeof globalThis.fetch; calls: Call[] } => {
  const calls: Call[] = [];
  // the client always passes a string url
  const fetch = ((input: string, init?: RequestInit) => {
    const body: unknown =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({
      url: input,
      method: init?.method ?? "GET",
      authorization: new Headers(init?.headers).get("authorization"),
      body,
    });
    return Promise.resolve(
      answer(input.replace("https://rf.example/api", ""), body),
    );
  }) as typeof globalThis.fetch;
  return { fetch, calls };
};

const json = (
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response =>
  Response.json(body, {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** a PrDetail as reviewflow 6.15 returns it, trimmed to what the client reads */
const prDetail = (overrides: Record<string, unknown> = {}): unknown => ({
  _id: "pr-1",
  ownerRepo: "reviewflow/widgets",
  number: 8655,
  title: "chore: hourly triage",
  url: "https://github.com/reviewflow/widgets/pull/8655",
  headRef: "chore/claude/hourly-monitoring-triage-GEN-8098",
  baseRef: "main",
  headSha: "abc",
  baseSha: "def",
  state: "open",
  reviewState: "approved",
  creator: { id: 1, login: "christophehurpeau" },
  checks: { conclusion: "passed", passed: 11, failed: 0, pending: 0 },
  unresolvedThreads: null,
  mergeable: "mergeable",
  flowDates: { closedAt: null },
  myBuckets: ["ready-to-merge"],
  updatedAt: "2026-10-16T09:00:00.000Z",
  ...overrides,
});

const client = (fetch: typeof globalThis.fetch) =>
  createReviewflowClient({ url: "https://rf.example", token: "rfp_x", fetch });

describe("readPrDetail", () => {
  it("reads the fields the client keeps", () => {
    expect(readPrDetail(prDetail())).toEqual({
      id: "pr-1",
      ownerRepo: "reviewflow/widgets",
      number: 8655,
      title: "chore: hourly triage",
      url: "https://github.com/reviewflow/widgets/pull/8655",
      headRef: "chore/claude/hourly-monitoring-triage-GEN-8098",
      baseRef: "main",
      headSha: "abc",
      baseSha: "def",
      state: "open",
      reviewState: "approved",
      author: "christophehurpeau",
      authorPerson: { login: "christophehurpeau", avatarUrl: null },
      checks: {
        conclusion: "passed",
        passed: 11,
        failed: 0,
        pending: 0,
        running: 0,
        failedNames: [],
        failedChecksAndStatuses: [],
        checkRuns: null,
        statuses: null,
      },
      lintFailed: false,
      approvedBy: [],
      changesRequestedBy: [],
      requestedReviewers: [],
      reRequestedReviewers: [],
      requestedTeams: [],
      assignees: [],
      assigneePeople: [],
      reviewers: [],
      labels: [],
      labelDetails: [],
      statusLinks: [],
      changes: null,
      createdAt: null,
      openedAt: null,
      approvedAt: null,
      unresolvedThreads: null,
      conversationResolutionRequired: null,
      automergeLabel: null,
      skipCiLabel: null,
      approvalReleasesAutoMerge: null,
      autoMergeCommitMessage: null,
      mergeBy: null,
      viewerState: null,
      mergeable: "mergeable",
      closedAt: null,
      commentActivityAt: null,
      reviewActivityAt: null,
      reviewCommentActivityAt: null,
      bodyEditedAt: null,
      updatedAt: "2026-10-16T09:00:00.000Z",
    });
  });

  it("reads what the viewer may do", () => {
    const viewerState = {
      reviewProgress: "decided",
      canDeclineReview: true,
      canMerge: false,
      canRequestReviewAgain: true,
    };
    expect(readPrDetail(prDetail({ viewerState })).viewerState).toEqual(
      viewerState,
    );
  });

  it("takes a right it cannot read for a refusal", () => {
    expect(
      readPrDetail(
        prDetail({ viewerState: { reviewProgress: "none", canMerge: "yes" } }),
      ).viewerState,
    ).toEqual({
      reviewProgress: "none",
      canDeclineReview: false,
      canMerge: false,
      canRequestReviewAgain: false,
    });
  });

  it.each([undefined, null, "none", {}, { reviewProgress: "paused" }])(
    "does not know what the viewer may do from %j",
    (viewerState) => {
      expect(readPrDetail(prDetail({ viewerState })).viewerState).toBeNull();
    },
  );

  it("reads the failed checks with their urls", () => {
    const failedChecksAndStatuses = [
      { name: "build", url: "https://ci.example/build" },
      { name: "legacy", url: null },
    ];
    expect(
      readPrDetail(
        prDetail({
          checks: {
            conclusion: "failed",
            failedNames: ["build", "legacy"],
            failedChecksAndStatuses,
          },
        }),
      ).checks.failedChecksAndStatuses,
    ).toEqual(failedChecksAndStatuses);
  });

  it("names the failed checks of a server that sends no url", () => {
    expect(
      readPrDetail(
        prDetail({ checks: { conclusion: "failed", failedNames: ["build"] } }),
      ).checks.failedChecksAndStatuses,
    ).toEqual([{ name: "build", url: null }]);
  });

  it("reads the people with their avatar, the reviewers, the labels' colors and the commit count", () => {
    const read = readPrDetail(
      prDetail({
        creator: {
          id: 1,
          login: "christophehurpeau",
          avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
        },
        assignees: [{ id: 2, login: "ada" }],
        reviewers: [
          {
            id: 3,
            login: "linus",
            avatarUrl: "https://avatars.githubusercontent.com/u/3?v=4",
            state: "approved",
            submittedAt: "2026-10-16T08:00:00.000Z",
            requestedAt: null,
          },
          { id: 4, login: "later", state: "aStateAddedLater" },
        ],
        labels: [
          { id: 5, name: "bug", color: "d73a4a", description: "broken" },
          { id: 6, name: "old" },
        ],
        changes: { changedFiles: 2, additions: 3, deletions: 4, commits: 5 },
        flowDates: { createdAt: "2026-10-15T08:00:00.000Z" },
      }),
    );
    expect(read).toMatchObject({
      authorPerson: {
        login: "christophehurpeau",
        avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
      },
      assigneePeople: [{ login: "ada", avatarUrl: null }],
      reviewers: [
        {
          login: "linus",
          avatarUrl: "https://avatars.githubusercontent.com/u/3?v=4",
          state: "approved",
          submittedAt: "2026-10-16T08:00:00.000Z",
        },
      ],
      labelDetails: [
        { name: "bug", color: "d73a4a", description: "broken" },
        { name: "old", color: null, description: null },
      ],
      changes: { changedFiles: 2, additions: 3, deletions: 4, commits: 5 },
      createdAt: "2026-10-15T08:00:00.000Z",
    });
  });

  it("reads no commit count from an older reviewflow", () => {
    expect(
      readPrDetail(
        prDetail({ changes: { changedFiles: 2, additions: 3, deletions: 4 } }),
      ).changes,
    ).toEqual({ changedFiles: 2, additions: 3, deletions: 4, commits: null });
  });

  it("reads the label names and the activity dates, absent from an older reviewflow", () => {
    expect(
      readPrDetail(
        prDetail({
          labels: [
            { id: 1, name: "bug" },
            { id: 2 },
            { id: 3, name: ":rocket: ship" },
          ],
          flowDates: {
            lastReviewCommentActivityAt: "2026-10-18T09:00:00.000Z",
            lastBodyEditedAt: "2026-10-18T10:00:00.000Z",
          },
        }),
      ),
    ).toMatchObject({
      labels: ["bug", ":rocket: ship"],
      reviewCommentActivityAt: "2026-10-18T09:00:00.000Z",
      bodyEditedAt: "2026-10-18T10:00:00.000Z",
    });
  });

  it("reads reviewflow's status line", () => {
    expect(
      readPrDetail(
        prDetail({
          checks: {
            conclusion: "in-progress",
            runningCount: 2,
            failedNames: ["build", "e2e"],
            checkRuns: null,
            statuses: null,
            passed: 3,
            failed: 2,
            pending: 2,
          },
          lintFailed: true,
          approvedBy: [{ id: 2, login: "alice" }],
          changesRequestedBy: [{ id: 3, login: "bob" }],
          requestedReviewers: [{ id: 4, login: "carol" }],
          reRequestedReviewers: [
            { id: 3, login: "bob" },
            { id: 4, login: "carol" },
          ],
          requestedTeams: ["frontend"],
          changes: { changedFiles: 3, additions: 120, deletions: 4 },
        }),
      ),
    ).toMatchObject({
      checks: {
        conclusion: "inProgress",
        running: 2,
        failedNames: ["build", "e2e"],
        checkRuns: null,
        statuses: null,
      },
      lintFailed: true,
      approvedBy: ["alice"],
      changesRequestedBy: ["bob"],
      requestedReviewers: ["carol"],
      reRequestedReviewers: ["bob", "carol"],
      requestedTeams: ["frontend"],
      changes: { changedFiles: 3, additions: 120, deletions: 4 },
    });
  });

  it("reads the people, the resolved links and the flow dates", () => {
    expect(
      readPrDetail(
        prDetail({
          assignees: [{ id: 2, login: "alice", avatarUrl: "https://a" }],
          statusLinks: [
            {
              name: "notion",
              label: "GEN-1",
              url: "https://n/1",
              type: "success",
            },
            { name: "jira", label: "J-2", url: "https://j/2", type: "failure" },
          ],
          flowDates: {
            openedAt: "2026-10-15T09:00:00.000Z",
            approvedAt: "2026-10-16T09:00:00.000Z",
            closedAt: null,
            commentActivityAt: null,
            reviewActivityAt: null,
          },
        }),
      ),
    ).toMatchObject({
      assignees: ["alice"],
      statusLinks: [{ name: "notion", label: "GEN-1", url: "https://n/1" }],
      openedAt: "2026-10-15T09:00:00.000Z",
      approvedAt: "2026-10-16T09:00:00.000Z",
    });
  });

  it("reads the commit message reviewflow expects and the viewer's merge-by setting", () => {
    expect(
      readPrDetail(
        prDetail({
          autoMergeCommitMessage: { title: "feat: ship (#1)", body: "" },
          mergeBy: "self",
        }),
      ),
    ).toMatchObject({
      autoMergeCommitMessage: { title: "feat: ship (#1)", body: "" },
      mergeBy: "self",
    });
    expect(
      readPrDetail(
        prDetail({
          autoMergeCommitMessage: { title: " ", body: "" },
          mergeBy: "someone",
        }),
      ),
    ).toMatchObject({ autoMergeCommitMessage: null, mergeBy: null });
    expect(
      readPrDetail(prDetail({ autoMergeCommitMessage: { title: "feat: x" } })),
    ).toMatchObject({ autoMergeCommitMessage: null });
  });

  it("reads a conclusion it does not know as unknown", () => {
    expect(
      readPrDetail(prDetail({ checks: { conclusion: "skipped" } })).checks,
    ).toMatchObject({ conclusion: "unknown", running: 0, failedNames: [] });
  });

  it("reads a server that predates baseRef as no base", () => {
    expect(readPrDetail(prDetail({ baseRef: undefined }))).toMatchObject({
      baseRef: null,
    });
  });

  it("reads a state or review state it does not know as unknown", () => {
    expect(
      readPrDetail(prDetail({ state: "queued", reviewState: "maybe" })),
    ).toMatchObject({ state: null, reviewState: null });
  });

  it("refuses a pull request without its identity", () => {
    expect(() => readPrDetail({ number: 1 })).toThrow(/cannot read/);
  });
});

describe("createReviewflowClient", () => {
  it("reads the closed pull requests, of every account without one", async () => {
    const { fetch, calls } = fakeFetch(() => json({ total: 3, prs: [] }));

    await expect(client(fetch).closedPrs(null)).resolves.toEqual({
      total: 3,
      prs: [],
    });
    await client(fetch).closedPrs("reviewflow");

    expect(calls[0]).toMatchObject({
      url: "https://rf.example/api/closed-prs/v1",
    });
    expect(calls[1]).toMatchObject({
      url: "https://rf.example/api/closed-prs/v1?account=reviewflow",
    });
  });

  it("fails on closed pull requests it cannot read", async () => {
    const { fetch } = fakeFetch(() => json({ total: 3 }));

    await expect(client(fetch).closedPrs(null)).rejects.toThrow(
      "closed pull requests",
    );
  });

  it("never puts the token in a failure, even when the server echoes it", async () => {
    const { fetch } = fakeFetch(() =>
      json(
        { error: { code: "unauthorized", message: "bad token rfp_x" } },
        401,
      ),
    );
    await expect(client(fetch).me()).rejects.toThrow(
      "reviewflow answered 401 unauthorized: bad token [token]",
    );

    const unreachable = (() =>
      Promise.reject(
        new Error("connect failed for Bearer rfp_x"),
      )) as typeof globalThis.fetch;
    await expect(client(unreachable).me()).rejects.toThrow(
      "reviewflow could not be reached at https://rf.example: connect failed for Bearer [token]",
    );
  });

  it("sends the token as a bearer", async () => {
    const { fetch, calls } = fakeFetch(() =>
      json({
        user: { id: 1, login: "christophehurpeau" },
        accounts: [
          { id: 1, login: "christophehurpeau", type: "User", teams: [] },
          { id: 2, login: "reviewflow", type: "Organization", teams: [] },
        ],
      }),
    );

    await expect(client(fetch).me()).resolves.toEqual({
      login: "christophehurpeau",
      accounts: [
        { login: "christophehurpeau", type: "User" },
        { login: "reviewflow", type: "Organization" },
      ],
    });
    expect(calls[0]).toMatchObject({
      url: "https://rf.example/api/me/v1",
      authorization: "Bearer rfp_x",
    });
  });

  it("reads every pull request of a branch, the newest as `pr`", async () => {
    const { fetch } = fakeFetch(() =>
      json({
        results: [
          {
            found: true,
            prs: [
              prDetail({ headRef: "feat/a", number: 12 }),
              prDetail({ headRef: "feat/a", number: 9 }),
            ],
          },
        ],
      }),
    );

    const [result] = await client(fetch).lookup([
      { ownerRepo: "o/r", headRef: "feat/a" },
    ]);

    expect(result).toMatchObject({
      found: true,
      pr: { number: 12 },
      prs: [{ number: 12 }, { number: 9 }],
    });
  });

  it("refuses a found result with no pull request", async () => {
    const { fetch } = fakeFetch(() =>
      json({ results: [{ found: true, prs: [] }] }),
    );

    await expect(
      client(fetch).lookup([{ ownerRepo: "o/r", headRef: "feat/a" }]),
    ).rejects.toThrow("reviewflow returned a lookup the client cannot read");
  });

  it("splits a lookup past 200 targets and keeps the order", async () => {
    const { fetch, calls } = fakeFetch((_path, body) => {
      const { targets } = body as { targets: { headRef: string }[] };
      return json({
        results: targets.map(({ headRef }) =>
          headRef === "b-250"
            ? { found: true, prs: [prDetail({ headRef })] }
            : { found: false, reason: "noPr" },
        ),
      });
    });
    const targets = Array.from({ length: 250 }, (_, index) => ({
      ownerRepo: "o/r",
      headRef: `b-${String(index + 1)}`,
    }));

    const results = await client(fetch).lookup(targets);

    expect(calls).toHaveLength(2);
    expect(results).toHaveLength(250);
    expect(results[249]).toMatchObject({ found: true });
    expect(results[0]).toEqual({ found: false, reason: "noPr" });
  });

  it("reads a lookup reason it does not know as notTracked, never noPr", async () => {
    const { fetch } = fakeFetch(() =>
      json({ results: [{ found: false, reason: "archived" }] }),
    );

    await expect(
      client(fetch).lookup([{ ownerRepo: "o/r", headRef: "b" }]),
    ).resolves.toEqual([{ found: false, reason: "notTracked" }]);
  });

  it("follows a bucket's pages, dropping a row a page repeats", async () => {
    const { fetch, calls } = fakeFetch((path) => {
      if (path === "/board/v1?account=reviewflow") {
        return json({
          groups: [
            {
              key: "requesting-attention",
              title: "PRs requesting your attention",
              buckets: [
                {
                  key: "requested-reviews",
                  title: "Requested reviews",
                  total: 3,
                  prs: [prDetail({ _id: "a" }), prDetail({ _id: "b" })],
                  nextPage: "page-2",
                },
              ],
            },
          ],
        });
      }
      expect(path).toBe(
        "/board-bucket/v1?bucket=requested-reviews&account=reviewflow&page=page-2",
      );
      return json({
        key: "requested-reviews",
        title: "Requested reviews",
        total: 3,
        prs: [prDetail({ _id: "b" }), prDetail({ _id: "c" })],
        nextPage: null,
      });
    });

    const [group] = await client(fetch).board("reviewflow");

    expect(calls).toHaveLength(2);
    expect(group?.buckets[0]?.prs.map(({ id }) => id)).toEqual(["a", "b", "c"]);
    expect(group?.buckets[0]?.total).toBe(3);
  });

  it("stops after the page cap rather than reading a bucket forever", async () => {
    const { fetch, calls } = fakeFetch((path) =>
      path.startsWith("/board/v1")
        ? json({
            groups: [
              {
                key: "g",
                title: "g",
                buckets: [
                  { key: "k", title: "k", total: 9999, prs: [], nextPage: "p" },
                ],
              },
            ],
          })
        : json({ key: "k", title: "k", total: 9999, prs: [], nextPage: "p" }),
    );

    await client(fetch).board("o");

    expect(calls).toHaveLength(1 + maxExtraPagesPerBucket);
  });

  it("reports the api's error envelope and Retry-After", async () => {
    const { fetch } = fakeFetch(() =>
      json(
        { error: { code: "rateLimited", message: "Too many requests" } },
        429,
        { "retry-after": "3" },
      ),
    );

    await expect(client(fetch).me()).rejects.toMatchObject({
      code: reviewflowErrorCode,
      status: 429,
      message:
        "reviewflow answered 429 rateLimited: Too many requests (retry after 3s)",
    });
  });

  it("reads one pull request, and none where reviewflow cannot answer for it", async () => {
    const { fetch, calls } = fakeFetch((path) => {
      if (path === "/pr/v1/reviewflow/app/1") {
        return json(
          prDetail({
            number: 1,
            conversationResolutionRequired: true,
            automergeLabel: ":vertical_traffic_light: automerge",
            skipCiLabel: ":vertical_traffic_light: skip-ci",
            approvalReleasesAutoMerge: false,
          }),
        );
      }
      if (path === "/pr/v1/other/app/1") {
        return json({ error: { code: "forbidden", message: "" } }, 403);
      }
      if (path === "/pr/v1/reviewflow/app/2") {
        return json({ error: { code: "notFound", message: "" } }, 404);
      }
      return json({ error: { code: "rateLimited", message: "" } }, 429);
    });

    await expect(client(fetch).pr("reviewflow/app", 1)).resolves.toMatchObject({
      number: 1,
      baseRef: "main",
      conversationResolutionRequired: true,
      automergeLabel: ":vertical_traffic_light: automerge",
      skipCiLabel: ":vertical_traffic_light: skip-ci",
      approvalReleasesAutoMerge: false,
    });
    await expect(client(fetch).pr("other/app", 1)).resolves.toBeNull();
    await expect(client(fetch).pr("reviewflow/app", 2)).resolves.toBeNull();
    await expect(client(fetch).pr("reviewflow/app", 3)).rejects.toMatchObject({
      status: 429,
    });
    expect(calls[0]?.url).toBe("https://rf.example/api/pr/v1/reviewflow/app/1");
  });

  it("says which server could not be reached", async () => {
    const fetch = (() =>
      Promise.reject(new TypeError("fetch failed"))) as typeof globalThis.fetch;

    await expect(client(fetch).board("o")).rejects.toThrow(
      "reviewflow could not be reached at https://rf.example: fetch failed",
    );
  });
});
