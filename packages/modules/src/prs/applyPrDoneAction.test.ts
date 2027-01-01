import { describe, expect, it } from "vitest";
import type { NotificationSummary } from "../notifications/NotificationsService.ts";
import type { MyPrsList, PrSummary } from "./Pr.ts";
import {
  applyNotificationDoneAction,
  applyPrDoneAction,
} from "./applyPrDoneAction.ts";
import type { PrDoneAction } from "./doneActions.ts";

const alice = { id: 1, login: "alice" };
const bob = { id: 2, login: "bob" };

const buildPr = (overrides: Partial<PrSummary> = {}): PrSummary => ({
  _id: "pr-1",
  orgLogin: "reviewflow",
  repoName: "reviewflow",
  number: 1,
  title: "feat: something",
  url: "https://github.com/reviewflow/reviewflow/pull/1",
  headRef: null,
  headSha: null,
  isDraft: false,
  checks: { conclusion: "passed", runningCount: 0, failedNames: [] },
  lintFailed: false,
  statusLinks: [],
  labels: [],
  reviewState: null,
  approvedBy: [],
  changesRequestedBy: [alice, bob],
  requestedReviewers: [],
  reRequestedReviewers: [],
  requestedTeams: [],
  assignees: [],
  unresolvedThreads: null,
  canEnableAutoMerge: true,
  autoMergeSkipCi: null,
  isReadyToMerge: true,
  reviewersToAskAgain: [alice],
  viewerCanDecline: true,
  ...overrides,
});

const requestReview = (...logins: string[]): PrDoneAction => ({
  kind: "requestReview",
  logins,
});

const apply = (
  action: PrDoneAction,
  bucket: MyPrsList,
  pr = buildPr(),
): PrSummary | null => applyPrDoneAction(pr, bucket, action);

describe("applyPrDoneAction", () => {
  it("takes a merged pull request away", () => {
    expect(apply({ kind: "merge" }, "ready-to-merge")).toBeNull();
  });

  it("keeps the row of an auto-merge, without its buttons", () => {
    expect(apply({ kind: "enableAutoMerge" }, "ready-to-merge")).toMatchObject({
      canEnableAutoMerge: false,
      isReadyToMerge: false,
    });
  });

  it("takes a declined review away, from the reviews asked only", () => {
    expect(apply({ kind: "decline" }, "requested-reviews")).toBeNull();
    expect(apply({ kind: "decline" }, "re-requested-reviews")).toBeNull();
    expect(apply({ kind: "decline" }, "waiting-for-review")).toMatchObject({
      viewerCanDecline: false,
    });
  });

  it("takes the row away once everyone was asked again, whatever the case of their login", () => {
    const action = requestReview("Alice", "bob");

    expect(apply(action, "changes-requested")).toBeNull();
    expect(apply(action, "waiting-for-review")).toMatchObject({
      reviewersToAskAgain: [],
    });
  });

  it("keeps the row while someone remains, without its button", () => {
    expect(apply(requestReview("alice"), "changes-requested")).toMatchObject({
      changesRequestedBy: [alice, bob],
      reviewersToAskAgain: [],
    });
  });

  it.each<[string, PrDoneAction, Partial<PrSummary>]>([
    [
      "the auto-merge",
      { kind: "enableAutoMerge" },
      { canEnableAutoMerge: false, isReadyToMerge: false },
    ],
    ["the decline", { kind: "decline" }, { viewerCanDecline: false }],
    [
      "the request, someone remaining",
      requestReview("alice"),
      { changesRequestedBy: [bob] },
    ],
  ])("leaves a row showing %s as it is", (_, action, overrides) => {
    const pr = buildPr(overrides);

    expect(apply(action, "changes-requested", pr)).toBe(pr);
  });

  it("gives the same object back for the same row and action", () => {
    const pr = buildPr();
    const action = requestReview("alice");

    expect(apply(action, "changes-requested", pr)).toBe(
      apply(action, "changes-requested", pr),
    );
    expect(apply(requestReview("alice"), "changes-requested", pr)).not.toBe(
      apply(action, "changes-requested", pr),
    );
  });
});

describe("applyNotificationDoneAction", () => {
  const notification: NotificationSummary = {
    _id: "notification-1",
    status: "todo",
    orgLogin: "reviewflow",
    repoName: "reviewflow",
    number: 1,
    title: "feat: something",
    prId: "pr-1",
    requestedByLogin: null,
    isTeamRequest: false,
    notifiedAt: new Date(0),
    doneReason: null,
  };

  it("ends a declined one, listed among the done ones only", () => {
    const decline: PrDoneAction = { kind: "decline" };

    expect(applyNotificationDoneAction(notification, "todo", decline)).toBe(
      null,
    );
    const ended = applyNotificationDoneAction(notification, "all", decline);
    expect(ended).toMatchObject({
      status: "done",
      doneReason: "request-removed",
    });
    expect(applyNotificationDoneAction(ended!, "all", decline)).toBe(ended);
  });

  it("leaves it as it is for anything else", () => {
    expect(
      applyNotificationDoneAction(notification, "todo", { kind: "merge" }),
    ).toBe(notification);
  });
});
