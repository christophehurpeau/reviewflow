import type { PullRequestPart } from "../api/pullRequest.ts";
import { pullRequestParts } from "../utils/pullRequestPart.ts";
import type { ReviewflowPrDetail } from "./client.ts";

const fieldValues = {
  title: (pr) => pr.title,
  headRef: (pr) => pr.headRef,
  baseRef: (pr) => pr.baseRef,
  headSha: (pr) => pr.headSha,
  baseSha: (pr) => pr.baseSha,
  state: (pr) => pr.state,
  reviewState: (pr) => pr.reviewState,
  author: (pr) => pr.author,
  checks: (pr) => pr.checks,
  checksConclusion: (pr) => pr.checks.conclusion,
  approvedBy: (pr) => pr.approvedBy,
  changesRequestedBy: (pr) => pr.changesRequestedBy,
  requestedReviewers: (pr) => pr.requestedReviewers,
  reRequestedReviewers: (pr) => pr.reRequestedReviewers,
  requestedTeams: (pr) => pr.requestedTeams,
  assignees: (pr) => pr.assignees,
  labels: (pr) => pr.labels,
  mergeable: (pr) => pr.mergeable,
  unresolvedThreads: (pr) => pr.unresolvedThreads,
  noUnresolvedThreads: (pr) => pr.unresolvedThreads === 0,
  reviewActivityAt: (pr) => pr.reviewActivityAt,
  commentActivityAt: (pr) => pr.commentActivityAt,
  reviewCommentActivityAt: (pr) => pr.reviewCommentActivityAt,
  bodyEditedAt: (pr) => pr.bodyEditedAt,
  closedAt: (pr) => pr.closedAt,
} satisfies Record<string, (pr: ReviewflowPrDetail) => unknown>;

/** What reviewflow knows of a pull request, field by field. */
export type PullRequestField = keyof typeof fieldValues;

/**
 * What each part of the pull request screen shows, as far as reviewflow knows
 * it. A part changes when one of its fields does: a push moves every part
 * (each names the head), the checks move the checks and only their
 * conclusion moves the header's merge state, a comment moves the timeline
 * alone, an edited description the header alone. The last open conversation
 * being resolved, or a first one opened, moves the merge state too: a branch
 * protection may require every conversation resolved, while a count going
 * from 2 to 1 changes nothing there and stays the timeline's.
 *
 * What reviewflow does not carry is in no field and moves nothing: a
 * reaction, the viewed marks, the base branch moving under an unchanged pull
 * request ("behind"), the viewer's rights. A read the app makes after some time,
 * or an explicit refresh, reads those.
 */
export const partFields: Record<PullRequestPart, readonly PullRequestField[]> =
  {
    detail: [
      "title",
      "headRef",
      "baseRef",
      "headSha",
      "baseSha",
      "state",
      "reviewState",
      "author",
      "checksConclusion",
      "approvedBy",
      "changesRequestedBy",
      "requestedReviewers",
      "reRequestedReviewers",
      "requestedTeams",
      "assignees",
      "labels",
      "mergeable",
      "noUnresolvedThreads",
      "reviewActivityAt",
      "bodyEditedAt",
      "closedAt",
    ],
    checks: ["headSha", "checks"],
    timeline: [
      "headSha",
      "baseSha",
      "baseRef",
      "title",
      "state",
      "labels",
      "assignees",
      "requestedReviewers",
      "reRequestedReviewers",
      "requestedTeams",
      "approvedBy",
      "changesRequestedBy",
      "reviewActivityAt",
      "commentActivityAt",
      "reviewCommentActivityAt",
      "unresolvedThreads",
    ],
    commits: ["headSha", "baseSha"],
    files: ["headSha", "baseSha"],
  };

/**
 * What one part shows of reviewflow's copy, as a key: two copies with the
 * same key show that part alike. A host may persist it (vigie's daemon keys
 * its cached reads with it), so it is compared for equality only; a version
 * changing a part's fields changes it, which costs one read again.
 */
export const partFingerprint = (
  pr: ReviewflowPrDetail,
  part: PullRequestPart,
): string =>
  JSON.stringify(partFields[part].map((field) => fieldValues[field](pr)));

/** The fields of reviewflow's copy a change moved. */
export const changedPullRequestFields = (
  previous: ReviewflowPrDetail,
  next: ReviewflowPrDetail,
): PullRequestField[] =>
  (Object.keys(fieldValues) as PullRequestField[]).filter(
    (field) =>
      JSON.stringify(fieldValues[field](previous)) !==
      JSON.stringify(fieldValues[field](next)),
  );

/** The parts of the pull request screen a reviewflow change makes stale. */
export const changedPullRequestParts = (
  previous: ReviewflowPrDetail,
  next: ReviewflowPrDetail,
): PullRequestPart[] => {
  const changed = new Set(changedPullRequestFields(previous, next));
  return pullRequestParts.filter((part) =>
    partFields[part].some((field) => changed.has(field)),
  );
};
