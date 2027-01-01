import type { PullRequestDetail, PullRequestEdit } from "@reviewflow/sdk";

/**
 * What the screen only asking again for a review offers: `edit` asks it from
 * `logins`, or there is nothing to do here, for `reason`.
 */
export type RequestReviewStep =
  | { kind: "request"; logins: string[]; edit: PullRequestEdit }
  | { kind: "refused"; reason: string };

export interface RequestReviewStepParams {
  pullRequest: Pick<
    PullRequestDetail,
    "headSha" | "requestedReviewers" | "reviews" | "state" | "viewerCanUpdate"
  >;
  viewer: string;
}

/**
 * Whether `viewer` is offered to ask the author of `review` to review again.
 * GitHub refuses it from a bot, and a deleted account cannot be asked.
 */
export const canAskReviewAgain = (
  pullRequest: Pick<PullRequestDetail, "state" | "viewerCanUpdate">,
  viewer: string,
  review: Pick<
    PullRequestDetail["reviews"][number],
    "author" | "authorIsBot" | "authorIsDeleted"
  >,
): boolean =>
  pullRequest.viewerCanUpdate &&
  review.authorIsBot !== true &&
  review.authorIsDeleted !== true &&
  review.author !== viewer &&
  pullRequest.state !== "merged";

const refused = (reason: string): RequestReviewStep => ({
  kind: "refused",
  reason,
});

const mentions = (logins: string[]): string =>
  logins.map((login) => `@${login}`).join(", ");

export const requestReviewStep = ({
  pullRequest,
  viewer,
}: RequestReviewStepParams): RequestReviewStep => {
  if (pullRequest.state === "merged") {
    return refused("This pull request is already merged.");
  }
  if (pullRequest.state === "closed") {
    return refused("This pull request is closed.");
  }
  // one review per person: their latest verdict, a dismissed one apart
  const standing = pullRequest.reviews.filter(
    (review) => review.state === "changesRequested",
  );
  if (standing.length === 0) {
    return refused("No one is requesting changes.");
  }
  // one refused login fails the whole request
  const people = standing.filter(
    (review) => review.authorIsBot !== true && review.authorIsDeleted !== true,
  );
  if (people.length === 0) {
    const who = standing.every((review) => review.authorIsBot === true)
      ? "bots"
      : "deleted accounts or bots";
    return refused(
      `Only ${who} are requesting changes, and a review cannot be requested from them.`,
    );
  }
  const requesters = people.map((review) => review.author);
  const asked = new Set(
    pullRequest.requestedReviewers.flatMap((reviewer) =>
      reviewer.kind === "user" ? [reviewer.login] : [],
    ),
  );
  const waiting = people.filter((review) => !asked.has(review.author));
  if (waiting.length === 0) {
    return refused(
      `A review is already requested again from ${mentions(requesters)}.`,
    );
  }
  // a commit not known is taken for an older one
  const pushedSince = waiting.filter(
    (review) => review.commitOid !== pullRequest.headSha,
  );
  if (pushedSince.length === 0) {
    return refused("No commits were pushed since changes were requested.");
  }
  const logins = pushedSince
    .filter((review) => canAskReviewAgain(pullRequest, viewer, review))
    .map((review) => review.author);
  if (logins.length === 0) {
    return refused(
      pullRequest.viewerCanUpdate
        ? "You cannot request your own review."
        : "You do not have permission to request reviews on this pull request.",
    );
  }
  return {
    kind: "request",
    logins,
    edit: {
      kind: "reviewers",
      add: logins,
      remove: [],
      addTeams: [],
      removeTeams: [],
    },
  };
};
