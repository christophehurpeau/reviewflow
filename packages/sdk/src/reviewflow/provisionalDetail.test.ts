import { describe, expect, it } from "vitest";
import type { ReviewflowPrDetail } from "./client.ts";
import { provisionalDetailOf } from "./provisionalDetail.ts";

const pr = (
  overrides: Partial<ReviewflowPrDetail> = {},
): ReviewflowPrDetail => ({
  id: "rf-1",
  ownerRepo: "owner/repo",
  number: 12,
  title: "feat: a thing",
  url: "https://github.com/owner/repo/pull/12",
  headRef: "feat/thing",
  baseRef: "main",
  headSha: "head",
  baseSha: "base",
  state: "open",
  reviewState: "requested",
  author: "ada",
  authorPerson: {
    login: "ada",
    avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
  },
  checks: {
    conclusion: "passed",
    passed: 1,
    failed: 0,
    pending: 0,
    running: 0,
    failedNames: [],
    failedChecksAndStatuses: [],
    checkRuns: null,
    statuses: null,
  },
  lintFailed: false,
  approvedBy: ["linus"],
  changesRequestedBy: [],
  requestedReviewers: ["me"],
  reRequestedReviewers: [],
  requestedTeams: ["core"],
  assignees: ["ada"],
  assigneePeople: [{ login: "ada", avatarUrl: null }],
  reviewers: [
    {
      login: "me",
      avatarUrl: "https://avatars.githubusercontent.com/u/2?v=4",
      state: "requested",
      submittedAt: null,
    },
    {
      login: "linus",
      avatarUrl: null,
      state: "approved",
      submittedAt: "2026-12-12T09:00:00.000Z",
    },
    { login: "bob", avatarUrl: null, state: "commented", submittedAt: null },
  ],
  labels: ["bug", "old"],
  labelDetails: [
    { name: "bug", color: "d73a4a", description: "broken" },
    { name: "old", color: null, description: null },
  ],
  statusLinks: [],
  createdAt: "2026-12-11T09:00:00.000Z",
  openedAt: "2026-12-11T09:00:00.000Z",
  approvedAt: null,
  changes: { changedFiles: 4, additions: 10, deletions: 2, commits: 3 },
  unresolvedThreads: 0,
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
  updatedAt: "2026-12-12T10:00:00.000Z",
  ...overrides,
});

describe("provisionalDetailOf", () => {
  it("stands in for GitHub's detail with what reviewflow holds, marked as reviewflow's", () => {
    const detail = provisionalDetailOf(pr(), "me");
    expect(detail).toMatchObject({
      source: "reviewflow",
      viewer: "me",
      fetchedAt: "2026-12-12T10:00:00.000Z",
      pullRequest: {
        title: "feat: a thing",
        state: "open",
        author: {
          login: "ada",
          avatarUrl: "https://avatars.githubusercontent.com/u/1?v=4",
        },
        headSha: "head",
        baseSha: "base",
        createdAt: "2026-12-11T09:00:00.000Z",
        additions: 10,
        deletions: 2,
        changedFiles: 4,
        commitsTotal: 3,
        mergeable: "mergeable",
        reviewDecision: "reviewRequired",
        labels: [
          { name: "bug", color: "d73a4a", description: "broken" },
          { name: "old", color: "ededed", description: null },
        ],
        assignees: [{ login: "ada", avatarUrl: null }],
        requestedReviewers: [
          {
            kind: "user",
            login: "me",
            avatarUrl: "https://avatars.githubusercontent.com/u/2?v=4",
          },
          { kind: "team", slug: "core", name: "core", avatarUrl: null },
        ],
        reviews: [
          {
            author: "linus",
            state: "approved",
            submittedAt: "2026-12-12T09:00:00.000Z",
          },
        ],
      },
    });
  });

  it("grants nothing only GitHub can tell: no right, no merge method, no description", () => {
    const pullRequest = provisionalDetailOf(pr(), "me")!.pullRequest;
    expect(pullRequest).toMatchObject({
      body: "",
      reactions: [],
      viewerCanReact: false,
      viewerCanUpdate: false,
      viewerCanUpdateBranch: false,
      viewerCanApplySuggestion: false,
      viewerCanEnableAutoMerge: false,
      viewerCanDisableAutoMerge: false,
      viewerCanMergeAsAdmin: false,
      mergeMethods: [],
      mergeState: "unknown",
      autoMerge: null,
    });
  });

  it("is null without what the screen cannot do without", () => {
    expect(provisionalDetailOf(pr({ state: null }), "me")).toBeNull();
    expect(provisionalDetailOf(pr({ headSha: null }), "me")).toBeNull();
    expect(provisionalDetailOf(pr({ changes: null }), "me")).toBeNull();
    expect(provisionalDetailOf(pr(), null)).toBeNull();
  });
});
