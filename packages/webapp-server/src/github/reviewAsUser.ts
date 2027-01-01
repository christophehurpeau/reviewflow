import { setTimeout as delay } from "node:timers/promises";
import type { ReviewflowPr } from "@reviewflow/core";
import { Logger } from "nightingale-logger";
import type { GithubRefusalMessages } from "./githubAsUser.ts";
import {
  createApi,
  isGithubError,
  prTarget,
  toResourcesServerError,
} from "./githubAsUser.ts";

const logger = new Logger("reviewflow:webapp-server:reviewAsUser");

export const startReviewBody = "I started the review";

const reviewRefusalMessages: GithubRefusalMessages = {
  refused: "Github refused the review",
  notAccepted: "Github could not accept the review",
  failed: "Could not submit the review on github",
};

/**
 * Submits the review as the logged in user, never as the reviewflow app: this is
 * what makes github stop listing them as awaiting a requested review, and what
 * attributes the comment to the person who pressed the button.
 *
 * The octokit error carries the user's token in `request.headers.authorization`,
 * so it is never rethrown nor logged as is.
 */
export const createReviewAsUser = async (
  accessToken: string,
  pr: ReviewflowPr,
): Promise<void> => {
  try {
    await createApi(accessToken).pulls.createReview({
      ...prTarget(pr),
      event: "COMMENT",
      body: startReviewBody,
    });
  } catch (error) {
    if (!isGithubError(error)) throw error;

    logger.error("Could not start the review on github", {
      status: error.status,
      message: error.response?.data?.message,
      prId: pr._id,
    });

    throw toResourcesServerError(error, reviewRefusalMessages);
  }
};

const declineRefusalMessages: GithubRefusalMessages = {
  refused: "Github refused the comment",
  notAccepted: "Github could not accept the comment",
  failed: "Could not post the comment on github",
};

/** As the logged in user: the reason is theirs, not reviewflow's. */
export const postDeclineReasonAsUser = async (
  accessToken: string,
  pr: ReviewflowPr,
  reason: string,
): Promise<void> => {
  const { owner, repo, pull_number: issueNumber } = prTarget(pr);
  try {
    await createApi(accessToken).issues.createComment({
      owner,
      repo,
      issue_number: issueNumber,
      body: `I declined the review\n\n${reason}`,
    });
  } catch (error) {
    if (!isGithubError(error)) throw error;

    logger.error("Could not post why the review is declined on github", {
      status: error.status,
      message: error.response?.data?.message,
      prId: pr._id,
    });

    throw toResourcesServerError(error, declineRefusalMessages);
  }
};

/**
 * Github retires the pending review request as a side effect of the review
 * submission, not as part of answering it: asking again in the same breath is
 * undone by that side effect landing afterwards, so it is given time to.
 */
const retireRequestSettleMs = 100;

/**
 * A comment review leaves a standing approval standing: github keeps the last
 * decision a reviewer made, so a pull request they had approved stays approved
 * while they are reviewing it again. Asking for their review again is what puts
 * that approval back in play.
 *
 * Best effort on purpose: it needs push access on the repository, which a
 * reviewer does not necessarily have, and the review comment — the thing the
 * reviewer asked for — has already been posted by the time this runs. It
 * reports whether github accepted, so nothing claims an approval was cleared
 * when it was not.
 */
export const requestOwnReviewAgain = async (
  accessToken: string,
  pr: ReviewflowPr,
  login: string,
): Promise<boolean> => {
  await delay(retireRequestSettleMs);

  try {
    await createApi(accessToken).pulls.requestReviewers({
      ...prTarget(pr),
      reviewers: [login],
    });
    return true;
  } catch (error) {
    logger.error("Could not request the review again on github", {
      status: isGithubError(error) ? error.status : undefined,
      message: isGithubError(error) ? error.response?.data?.message : undefined,
      prId: pr._id,
      login,
    });
    return false;
  }
};
