import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import * as slackUtils from "../../slack/utils.ts";
import { ExcludesFalsy } from "../../utils/Excludes.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { getReviewsState } from "../../utils/github/pullRequest/reviews.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { updateAfterReviewChange } from "./actions/updateAfterReviewChange.ts";
import { isAwaitingHumanReviewBody } from "./actions/utils/autoApproval.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";
import { getOwnersFromPullRequest } from "./utils/getRolesFromPullRequestAndReviewers.ts";

export default function reviewDismissed(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request_review.dismissed",
    (payload) => payload.pull_request,
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      const sender = context.payload.sender;
      const reviewer = context.payload.review.user!;

      const isByThisBot = checkIfIsThisBot(reviewer);
      // a person dismissing the wait for a human review overrides it until
      // the pull request changes again
      const isAwaitingHumanReviewDismissed =
        isByThisBot && isAwaitingHumanReviewBody(context.payload.review.body);

      if (
        reviewflowPrContext &&
        isByThisBot &&
        !isAwaitingHumanReviewDismissed
      ) {
        // reviewflow's approval, dismissed as stale by a new commit or by
        // reviewflow itself once a human approval stands alone
        const updatedPr = await fetchPr(context, pullRequest.number);
        const botReview = await syncAutoApproval({
          pullRequest: updatedPr,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
        });
        // a new review of the bot updates the status from its own event
        if (botReview === null) {
          await updateAfterReviewChange(
            updatedPr,
            context,
            appContext,
            repoContext,
            reviewflowPrContext,
            await getReviewsState(context, updatedPr),
          );
        }
        return;
      }

      if (
        /* repo is not ignored */
        reviewflowPrContext
      ) {
        const [updatedPr, reviewsState] = await Promise.all([
          fetchPr(context, pullRequest.number),
          getReviewsState(context, pullRequest),
        ]);

        await updateAfterReviewChange(
          updatedPr,
          context,
          appContext,
          repoContext,
          reviewflowPrContext,
          reviewsState,
        );
        if (isAwaitingHumanReviewDismissed) return;

        await syncAutoApproval({
          pullRequest: updatedPr,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
        });
      }

      if (repoContext.slack) {
        updateSlackHomeForPr(repoContext, pullRequest, {
          owners: true,
          otherLogins: [reviewer.login],
        });

        if (sender.login === reviewer.login) {
          const { owner, assigneesNotOwner } =
            getOwnersFromPullRequest(pullRequest);
          await Promise.all(
            [owner, ...assigneesNotOwner!]
              .filter(ExcludesFalsy)
              .filter(({ id }) => id !== reviewer.id)
              .map((ownerOrAssignee) =>
                repoContext.slack.postMessage("pr-review", ownerOrAssignee, {
                  text: `:recycle: ${repoContext.slack.mention(
                    reviewer.login,
                  )} dismissed their own review on ${slackUtils.createPrLink(
                    pullRequest,
                    repoContext,
                  )}`,
                }),
              ),
          );
        } else {
          await repoContext.slack.postMessage("pr-review", reviewer, {
            text: `:recycle: ${repoContext.slack.mention(
              sender.login,
            )} dismissed your review on ${slackUtils.createPrLink(
              pullRequest,
              repoContext,
            )}`,
          });
        }
      }
    },
  );
}
