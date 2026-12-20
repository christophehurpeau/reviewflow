import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type {
  PullRequestLabels,
  PullRequestWithDecentData,
} from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import type { StepsState } from "./utils/steps/calcStepsState.ts";
import { syncLabels } from "./utils/syncLabel.ts";

export const updateReviewStatus = async <
  EventName extends EventsWithRepository,
  TeamNames extends string,
>(
  pullRequest: PullRequestWithDecentData,
  context: ProbotEvent<EventName>,
  repoContext: RepoContext<TeamNames>,
  stepsState: StepsState,
  reviewflowPrContext: ReviewflowPrContext | null,
): Promise<PullRequestLabels> => {
  return syncLabels(
    pullRequest,
    context,
    [
      {
        label: repoContext.labels["code/needs-review"],
        shouldHaveLabel: stepsState.codeReview.isMissingReview,
      },
      {
        label: repoContext.labels["code/review-requested"],
        shouldHaveLabel:
          stepsState.codeReview.hasRequestedReviewers ||
          stepsState.codeReview.hasRequestedTeams,
      },
      {
        label: repoContext.labels["code/changes-requested"],
        shouldHaveLabel: stepsState.codeReview.hasChangesRequested,
      },
      {
        label: repoContext.labels["code/approved"],
        shouldHaveLabel: stepsState.codeReview.isApproved,
      },
    ],
    reviewflowPrContext
      ? {
          appContext: repoContext.appContext,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
        }
      : undefined,
  );
};
