import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { getReviewsState } from "../../utils/github/pullRequest/reviews.ts";
import { updateAfterReviewChange } from "./actions/updateAfterReviewChange.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";

export default function reviewRequested(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.review_requested",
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
          requestedReviewer
            ? {
                reviewerId: requestedReviewer.id,
                at: new Date(),
                isByThisBot: checkIfIsThisBot(sender),
              }
            : undefined,
        );
      }

      if (pullRequest.draft) return;

      updateSlackHomeForPr(repoContext, pullRequest, {
        owners: true,
        otherLogins: requestedReviewers.map((reviewer) => reviewer.login),
      });
    },
  );
}
