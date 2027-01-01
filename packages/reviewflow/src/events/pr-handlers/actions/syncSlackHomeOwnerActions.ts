import type { ReviewflowPr } from "@reviewflow/core";
import {
  automergeLabel,
  getReviewersToAskAgain,
  isReadyToMerge,
} from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { RepoContext } from "../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import type { SlackHomePullRequest } from "./utils/updateSlackHome.ts";
import { updateSlackHomeForPr } from "./utils/updateSlackHome.ts";

type OwnerActions = NonNullable<ReviewflowPr["slackHomeOwnerActions"]>;

const noOwnerActions: OwnerActions = {
  canMerge: false,
  reviewerIdsToAskAgain: [],
};

/** the state of an open pull request: handlers write it to mongo only */
type OpenPullRequestState = Pick<ReviewflowPr, "isClosed" | "isDraft">;

const readOwnerActions = (
  repoContext: RepoContext,
  reviewflowPr: ReviewflowPr,
  state: OpenPullRequestState,
): OwnerActions => {
  const pr = { ...reviewflowPr, ...state };
  const automergeLabelName = automergeLabel(repoContext.options);
  return {
    canMerge: isReadyToMerge({
      pr,
      isAutomergeLabel: ({ name }) => name === automergeLabelName,
    }),
    reviewerIdsToAskAgain: getReviewersToAskAgain(pr)
      .filter((user) => !checkIfUserIsBot(repoContext, user))
      .map(({ id }) => id)
      .toSorted((a, b) => a - b),
  };
};

const isSameOwnerActions = (a: OwnerActions, b: OwnerActions): boolean =>
  a.canMerge === b.canMerge &&
  a.reviewerIdsToAskAgain.join(",") === b.reviewerIdsToAskAgain.join(",");

interface SyncSlackHomeOwnerActionsOptions {
  appContext: AppContext;
  repoContext: RepoContext;
  pullRequest: SlackHomePullRequest & {
    closed_at?: string | null;
    draft?: boolean;
  };
  reviewflowPr: ReviewflowPr;
}

/**
 * Run after each event of one pull request, and after a rescheduled merge,
 * which can refuse an automerge request: republishes the home of its author
 * and assignees when `Merge` or `Re-request review` appears or goes, whichever
 * event changed that. A closed pull request leaves the home by its own event.
 */
export const syncSlackHomeOwnerActions = async ({
  appContext,
  repoContext,
  pullRequest,
  reviewflowPr,
}: SyncSlackHomeOwnerActionsOptions): Promise<void> => {
  if (pullRequest.closed_at) return;

  const slackHomeOwnerActions = readOwnerActions(repoContext, reviewflowPr, {
    isClosed: false,
    isDraft: pullRequest.draft ?? reviewflowPr.isDraft,
  });
  const previous = reviewflowPr.slackHomeOwnerActions ?? noOwnerActions;
  if (isSameOwnerActions(previous, slackHomeOwnerActions)) return;

  reviewflowPr.slackHomeOwnerActions = slackHomeOwnerActions;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { slackHomeOwnerActions },
  });
  updateSlackHomeForPr(repoContext, pullRequest, { owners: true });
};
