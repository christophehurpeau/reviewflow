import type {
  PullRequestDetailResponse,
  PullRequestRequestedReviewer,
  PullRequestReview,
} from "../api/pullRequest.ts";
import type { PrReviewDecision } from "../types/entities.ts";
import type {
  ReviewflowReviewState,
  ReviewflowReviewer,
} from "../types/reviewflow.ts";
import type { ReviewflowPrDetail } from "./client.ts";

/** GitHub's gray, for a label reviewflow stored before it kept the color */
const unknownLabelColor = "ededed";

const reviewDecisions: Record<ReviewflowReviewState, PrReviewDecision> = {
  approved: "approved",
  changesRequested: "changesRequested",
  requested: "reviewRequired",
  none: null,
};

const toRequestedReviewers = (
  reviewers: ReviewflowReviewer[],
  teams: string[],
): PullRequestRequestedReviewer[] => [
  ...reviewers
    .filter(({ state }) => state === "requested" || state === "reRequested")
    .map(({ login, avatarUrl }) => ({
      kind: "user" as const,
      login,
      avatarUrl,
    })),
  // reviewflow keeps a team's name only, which stands in for its slug
  ...teams.map((name) => ({
    kind: "team" as const,
    slug: name,
    name,
    avatarUrl: null,
  })),
];

/** As the detail's `reviews`: a decision or a dismissed one, not a comment nor a pending request */
const toReviews = (reviewers: ReviewflowReviewer[]): PullRequestReview[] =>
  reviewers.flatMap(({ login, state, submittedAt }) =>
    state === "approved" ||
    state === "changesRequested" ||
    state === "dismissed"
      ? [{ author: login, state, submittedAt }]
      : [],
  );

/**
 * What reviewflow holds of a pull request, as GitHub's detail, to show the
 * screen while GitHub is read; `source` is `reviewflow`. What only GitHub
 * knows is left empty or refused: no description (an empty `body` the screen
 * must not show as "no description"), no reaction, no merge method, no right
 * of the viewer. Null when reviewflow lacks what the screen cannot do without:
 * the state, the branches and their heads, the changes.
 */
export const provisionalDetailOf = (
  pr: ReviewflowPrDetail,
  viewer: string | null,
): PullRequestDetailResponse | null => {
  const { state, headRef, baseRef, headSha, baseSha, changes } = pr;
  if (
    state === null ||
    headRef === null ||
    baseRef === null ||
    headSha === null ||
    baseSha === null ||
    changes === null ||
    viewer === null
  ) {
    return null;
  }
  return {
    source: "reviewflow",
    fetchedAt: pr.updatedAt,
    checkedAt: pr.updatedAt,
    errors: [],
    viewer,
    pullRequest: {
      ownerRepo: pr.ownerRepo,
      number: pr.number,
      id: "",
      reactions: [],
      viewerCanReact: false,
      url: pr.url,
      title: pr.title,
      body: "",
      state,
      author: pr.authorPerson,
      headRef,
      baseRef,
      headSha,
      baseSha,
      createdAt: pr.createdAt ?? pr.openedAt ?? pr.updatedAt,
      updatedAt: pr.updatedAt,
      lastEditedAt: null,
      additions: changes.additions,
      deletions: changes.deletions,
      changedFiles: changes.changedFiles,
      mergeable: pr.mergeable,
      mergeState: "unknown",
      mergeMethods: [],
      mergeCommitMessages: {
        merge: { title: "", body: "" },
        squash: { title: "", body: "" },
      },
      viewerCanUpdate: false,
      viewerCanUpdateBranch: false,
      viewerCanApplySuggestion: false,
      autoMerge: null,
      viewerCanEnableAutoMerge: false,
      viewerCanDisableAutoMerge: false,
      viewerCanMergeAsAdmin: false,
      reviewDecision:
        pr.reviewState === null ? null : reviewDecisions[pr.reviewState],
      labels: pr.labelDetails.map(({ name, color, description }) => ({
        name,
        color: color ?? unknownLabelColor,
        description,
      })),
      assignees: pr.assigneePeople,
      requestedReviewers: toRequestedReviewers(pr.reviewers, pr.requestedTeams),
      reviews: toReviews(pr.reviewers),
      commitsTotal: changes.commits ?? 0,
    },
  };
};
