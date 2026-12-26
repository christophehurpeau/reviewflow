import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { updatePrCommentBodyIfNeeded } from "./updatePrCommentBody.ts";
import { calcDefaultOptions } from "./utils/body/prOptions.ts";
import { readCommentOptionsContext } from "./utils/body/readCommentOptionsContext.ts";
import {
  defaultCommentBody,
  filterClosedPullRequestInfos,
  updateCommentBodyInfos,
  updateCommentBodyProgress,
  updateCommentOptions,
} from "./utils/body/updateBody.ts";
import type { StepsState } from "./utils/steps/calcStepsState.ts";

interface UpdateCommentBodyOnCloseOptions<Name extends EventsWithRepository> {
  appContext: AppContext;
  repoContext: RepoContext;
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  reviewflowPrContext: ReviewflowPrContext;
  stepsState: StepsState;
}

export const updateCommentBodyOnClose = async <
  Name extends EventsWithRepository,
>({
  appContext,
  repoContext,
  context,
  pullRequest,
  reviewflowPrContext,
  stepsState,
}: UpdateCommentBodyOnCloseOptions<Name>): Promise<void> => {
  if (reviewflowPrContext.commentBody === defaultCommentBody) return;

  const { commentBody } = updateCommentOptions(
    repoContext.settings,
    context.payload.repository.html_url,
    await readCommentOptionsContext(repoContext, pullRequest),
    reviewflowPrContext.commentBody,
    calcDefaultOptions(repoContext, pullRequest.labels),
  );
  const commentBodyWithProgress = updateCommentBodyProgress(
    commentBody,
    stepsState,
  );
  const { lintStatuses } = reviewflowPrContext.reviewflowPr;

  await updatePrCommentBodyIfNeeded({
    appContext,
    context,
    reviewflowPrContext,
    newBody: lintStatuses
      ? updateCommentBodyInfos(
          commentBodyWithProgress,
          filterClosedPullRequestInfos(
            lintStatuses
              .map(({ status }) => status)
              .filter(({ inBody }) => inBody),
          ),
        )
      : commentBodyWithProgress,
  });
};
