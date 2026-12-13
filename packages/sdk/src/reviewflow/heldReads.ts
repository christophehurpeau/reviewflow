import type {
  PullRequestDetail,
  PullRequestDetailResponse,
  PullRequestPart,
  PullRequestReviewState,
  PullRequestTimelineItem,
  PullRequestTimelineResponse,
} from "../api/pullRequest.ts";
import type { PrState } from "../types/entities.ts";
import type { PullRequestField } from "./changedParts.ts";
import { partFields } from "./changedParts.ts";
import type { ReviewflowPrDetail } from "./client.ts";

/** The parts of a pull request the screen last read from GitHub. */
export interface HeldPullRequestReads {
  detail: PullRequestDetailResponse | undefined;
  timeline: PullRequestTimelineResponse | undefined;
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean => {
  const inA = new Set(a);
  const inB = new Set(b);
  return inA.size === inB.size && [...inB].every((value) => inA.has(value));
};

const isAtOrAfter = (asOf: string | null, at: string | null): boolean =>
  asOf !== null && at !== null && Date.parse(asOf) >= Date.parse(at);

const isClosed = (state: PrState | null): boolean =>
  state === "closed" || state === "merged";

const reviewersWith = (
  detail: PullRequestDetail,
  state: PullRequestReviewState,
): string[] =>
  detail.reviews
    .filter((review) => review.state === state)
    .map((review) => review.author);

const requestedUsers = (detail: PullRequestDetail): string[] =>
  detail.requestedReviewers.flatMap((reviewer) =>
    reviewer.kind === "user" ? [reviewer.login] : [],
  );

const requestedTeams = (detail: PullRequestDetail): string[] =>
  detail.requestedReviewers.flatMap((reviewer) =>
    reviewer.kind === "team" ? [reviewer.name] : [],
  );

/** reviewflow's review state follows from these, which GitHub holds */
const showsReviews = (pr: ReviewflowPrDetail, detail: PullRequestDetail) =>
  sameSet(reviewersWith(detail, "approved"), pr.approvedBy) &&
  sameSet(reviewersWith(detail, "changesRequested"), pr.changesRequestedBy) &&
  sameSet(requestedUsers(detail), [
    ...pr.requestedReviewers,
    ...pr.reRequestedReviewers,
  ]) &&
  sameSet(requestedTeams(detail), pr.requestedTeams);

/**
 * Whether the detail read shows a field as reviewflow now holds it. A date is
 * shown by a read whose `updatedAt` is at or after it: that read was made
 * after it. What GitHub's detail does not hold (the checks, the threads) is
 * never shown, and read again.
 */
const detailShows = (
  field: PullRequestField,
  pr: ReviewflowPrDetail,
  detail: PullRequestDetail,
): boolean => {
  switch (field) {
    case "title": {
      return detail.title === pr.title;
    }
    case "headRef": {
      return detail.headRef === pr.headRef;
    }
    case "baseRef": {
      return detail.baseRef === pr.baseRef;
    }
    case "headSha": {
      return detail.headSha === pr.headSha;
    }
    case "baseSha": {
      return detail.baseSha === pr.baseSha;
    }
    case "state": {
      return detail.state === pr.state;
    }
    case "closedAt": {
      return pr.closedAt === null
        ? !isClosed(detail.state)
        : isClosed(detail.state) && isAtOrAfter(detail.updatedAt, pr.closedAt);
    }
    case "mergeable": {
      // a closed pull request has no merge to offer
      return isClosed(detail.state) || detail.mergeable === pr.mergeable;
    }
    case "labels": {
      return sameSet(
        detail.labels.map((label) => label.name),
        pr.labels,
      );
    }
    case "assignees": {
      return sameSet(
        detail.assignees.map((assignee) => assignee.login),
        pr.assignees,
      );
    }
    case "approvedBy":
    case "changesRequestedBy":
    case "requestedReviewers":
    case "reRequestedReviewers":
    case "requestedTeams":
    case "reviewState": {
      return showsReviews(pr, detail);
    }
    case "reviewActivityAt":
    case "bodyEditedAt": {
      return isAtOrAfter(detail.updatedAt, pr[field]);
    }
    case "author":
    case "checks":
    case "checksConclusion":
    case "noUnresolvedThreads":
    case "commentActivityAt":
    case "reviewCommentActivityAt":
    case "unresolvedThreads": {
      return false;
    }
    default: {
      return field satisfies never;
    }
  }
};

const datesOf = (item: PullRequestTimelineItem): (string | null)[] => {
  switch (item.kind) {
    case "event": {
      return [item.createdAt];
    }
    case "thread": {
      return [
        item.createdAt,
        ...item.comments.flatMap((comment) => [
          comment.createdAt,
          comment.lastEditedAt,
        ]),
      ];
    }
    case "comment":
    case "review": {
      return [item.createdAt, item.lastEditedAt];
    }
    default: {
      return item satisfies never;
    }
  }
};

/** the latest date the timeline read holds: it was made after it */
const timelineAsOf = (
  timeline: readonly PullRequestTimelineItem[],
): string | null => {
  let latest: string | null = null;
  for (const date of timeline.flatMap(datesOf)) {
    if (
      date !== null &&
      (latest === null || Date.parse(date) > Date.parse(latest))
    ) {
      latest = date;
    }
  }
  return latest;
};

const showsState = (
  timeline: readonly PullRequestTimelineItem[],
  pr: ReviewflowPrDetail,
): boolean => {
  // a merge is final: its event is enough, whatever follows it (GitHub may list a `closed` one)
  if (pr.state === "merged") {
    return timeline.some(
      (item) => item.kind === "event" && item.action === "merged",
    );
  }
  if (pr.state !== "closed") return false;
  const last = timeline.findLast(
    (item) =>
      item.kind === "event" &&
      (item.action === "closed" || item.action === "reopened"),
  );
  return (
    last?.kind === "event" &&
    last.action === "closed" &&
    isAtOrAfter(last.createdAt, pr.closedAt)
  );
};

/**
 * Whether the timeline read shows a field as reviewflow now holds it. Its
 * dates are shown by a read holding an item at or after them. What GitHub
 * lists as events (labels, reviewers, a rename, a push) is shown when the
 * detail read shows it and the timeline read was made after the detail's last
 * update.
 */
const timelineShows = (
  field: PullRequestField,
  pr: ReviewflowPrDetail,
  { detail, timeline }: HeldPullRequestReads,
): boolean => {
  if (timeline === undefined) return false;
  const asOf = timelineAsOf(timeline.timeline);
  switch (field) {
    case "reviewActivityAt":
    case "commentActivityAt":
    case "reviewCommentActivityAt": {
      return isAtOrAfter(asOf, pr[field]);
    }
    case "unresolvedThreads": {
      return (
        !timeline.timelineTruncated &&
        timeline.timeline.filter(
          (item) => item.kind === "thread" && !item.resolved,
        ).length === pr.unresolvedThreads
      );
    }
    case "state": {
      return showsState(timeline.timeline, pr);
    }
    case "headSha":
    case "baseSha":
    case "baseRef":
    case "title":
    case "labels":
    case "assignees":
    case "requestedReviewers":
    case "reRequestedReviewers":
    case "requestedTeams":
    case "approvedBy":
    case "changesRequestedBy": {
      return (
        detail !== undefined &&
        detailShows(field, pr, detail.pullRequest) &&
        isAtOrAfter(asOf, detail.pullRequest.updatedAt)
      );
    }
    case "author":
    case "headRef":
    case "reviewState":
    case "checks":
    case "checksConclusion":
    case "mergeable":
    case "noUnresolvedThreads":
    case "bodyEditedAt":
    case "closedAt": {
      // not in the timeline's fields
      return false;
    }
    default: {
      return field satisfies never;
    }
  }
};

/**
 * Whether the last read of a part already shows every field a reviewflow
 * change moved in it: the screen's own read after an edit, made before
 * reviewflow heard of the edit, needs no other. Only the detail and the
 * timeline are told; any other part is read again.
 */
export const heldReadShowsChange = (
  part: PullRequestPart,
  change: { pr: ReviewflowPrDetail; fields: readonly PullRequestField[] },
  held: HeldPullRequestReads,
): boolean => {
  const fields = change.fields.filter((field) =>
    partFields[part].includes(field),
  );
  if (part === "detail") {
    const detail = held.detail?.pullRequest;
    return (
      detail !== undefined &&
      fields.every((field) => detailShows(field, change.pr, detail))
    );
  }
  if (part === "timeline") {
    return fields.every((field) => timelineShows(field, change.pr, held));
  }
  return false;
};
