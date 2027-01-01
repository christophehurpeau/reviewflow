import { hasPostedDeclineReason } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import * as slackUtils from "../../slack/utils.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { getReviewsState } from "../../utils/github/pullRequest/reviews.ts";
import { updateAfterReviewChange } from "./actions/updateAfterReviewChange.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";

export default function reviewRequestRemoved(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.review_request_removed",
    (payload) => payload.pull_request,
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      const sender = context.payload.sender;
      const requestedReviewer = (context.payload as any).requested_reviewer;
      const requestedTeam = (context.payload as any).requested_team;
      const requestedReviewers = requestedReviewer
        ? [requestedReviewer]
        : await repoContext.getMembersForTeams([requestedTeam.id]);
      const isMerged = false;
      const reviewflowPr = reviewflowPrContext?.reviewflowPr;
      const isDeclinedByReviewer =
        !!reviewflowPr &&
        !!requestedReviewer &&
        checkIfIsThisBot(sender) &&
        hasPostedDeclineReason(reviewflowPr, requestedReviewer.id);

      if (reviewflowPrContext && !repoContext.shouldIgnore) {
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

        if (
          requestedReviewer &&
          reviewflowPr?.reviewDeclines?.[requestedReviewer.id]
        ) {
          await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
            $unset: { [`reviewDeclines.${requestedReviewer.id}`]: true },
          });
        }
      }

      // don't send notification when PR is still in draft. Notifications will be send when the PR is ready to review.
      if (pullRequest.draft) return;

      if (repoContext.slack) {
        updateSlackHomeForPr(repoContext, pullRequest, {
          owners: true,
          requestedReviewers: true,
        });

        if (isDeclinedByReviewer) return;

        if (requestedReviewers.some((rr) => rr.login === sender.login)) {
          await Promise.all(
            requestedReviewers
              .filter(({ login }) => login !== sender.login)
              .map((potentialReviewer) => {
                return repoContext.slack.postMessage(
                  "pr-review",
                  potentialReviewer,
                  {
                    text: `:skull_and_crossbones: ${repoContext.slack.mention(
                      sender,
                    )} removed the request for your team _${slackUtils.escapeText(requestedTeam.name)}_ review on ${slackUtils.createPrLink(
                      pullRequest,
                      repoContext,
                    )}${isMerged ? " and PR is merged :tada:" : ""}`,
                  },
                  requestedTeam ? [requestedTeam.id] : undefined,
                );
              }),
          );
        } else {
          await Promise.all(
            requestedReviewers.map((potentialReviewer) => {
              return repoContext.slack.postMessage(
                "pr-review",
                potentialReviewer,
                {
                  text: `:skull_and_crossbones: ${repoContext.slack.mention(
                    sender,
                  )} removed the request for  ${
                    requestedTeam
                      ? `your team _${slackUtils.escapeText(requestedTeam.name)}_`
                      : "your"
                  } review on ${slackUtils.createPrLink(
                    pullRequest,
                    repoContext,
                  )}${isMerged ? " and PR is merged :tada:" : ""}`,
                },
                requestedTeam ? [requestedTeam.id] : undefined,
              );
            }),
          );
        }
      }
    },
  );
}
