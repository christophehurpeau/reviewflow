import { describe, expect, it } from "vitest";
import type {
  PullRequestDoneAction,
  ReviewflowBoardPr,
  ReviewflowViewerState,
} from "@reviewflow/sdk";
import { applyBoardDoneAction } from "./boardDoneActions.ts";

const viewerState: ReviewflowViewerState = {
  reviewProgress: "none",
  canDeclineReview: false,
  canMerge: true,
  canRequestReviewAgain: true,
};

const pr: ReviewflowBoardPr = {
  id: "pr-1",
  ownerRepo: "reviewflow/reviewflow",
  number: 1,
  title: "feat: something",
  url: "https://github.com/reviewflow/reviewflow/pull/1",
  headRef: null,
  baseRef: null,
  state: "open",
  reviewState: null,
  author: null,
  authorAvatarUrl: null,
  checksFailed: 0,
  checksConclusion: "passed",
  checksRunning: 0,
  failedChecks: [],
  lintFailed: false,
  approvedBy: [],
  changesRequestedBy: ["alice", "bob"],
  requestedReviewers: [],
  reRequestedReviewers: [],
  requestedTeams: [],
  assignees: [],
  statusLinks: [],
  changes: null,
  openedAt: null,
  approvedAt: null,
  closedAt: null,
  labels: [],
  unresolvedThreads: null,
  mergeable: "mergeable",
  viewerState,
  updatedAt: "2026-11-06T09:30:00.000Z",
};

const requestReview = (...logins: string[]): PullRequestDoneAction => ({
  kind: "requestReview",
  logins,
});

describe("applyBoardDoneAction", () => {
  it("takes a merged pull request away", () => {
    expect(applyBoardDoneAction(pr, "ready-to-merge", { kind: "merge" })).toBe(
      null,
    );
  });

  it("keeps the row of an auto-merge, without its button", () => {
    const action: PullRequestDoneAction = { kind: "enableAutoMerge" };
    const done = applyBoardDoneAction(pr, "ready-to-merge", action);

    expect(done?.viewerState).toEqual({ ...viewerState, canMerge: false });
    expect(applyBoardDoneAction(done!, "ready-to-merge", action)).toBe(done);
  });

  it("takes the row away once everyone was asked again", () => {
    const action = requestReview("Alice", "bob");

    expect(applyBoardDoneAction(pr, "changes-requested", action)).toBeNull();
    expect(
      applyBoardDoneAction(pr, "waiting-for-review", action)?.viewerState,
    ).toEqual({ ...viewerState, canRequestReviewAgain: false });
  });

  it("keeps it away while the board did not move a row already up to date", () => {
    const upToDate = { ...pr, changesRequestedBy: [] };
    const action = requestReview("alice", "bob");

    expect(
      applyBoardDoneAction(upToDate, "changes-requested", action),
    ).toBeNull();
    expect(applyBoardDoneAction(upToDate, "waiting-for-review", action)).toBe(
      upToDate,
    );
  });

  it("keeps the row while someone remains, without its button", () => {
    const action = requestReview("alice");

    expect(
      applyBoardDoneAction(pr, "changes-requested", action)?.viewerState,
    ).toEqual({ ...viewerState, canRequestReviewAgain: false });
    const upToDate = { ...pr, changesRequestedBy: ["bob"] };
    expect(applyBoardDoneAction(upToDate, "changes-requested", action)).toBe(
      upToDate,
    );
  });
});
