import { isDeepStrictEqual } from "node:util";
import type { ChecksAndStatuses } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import { getChecksAndStatusesForPullRequest } from "../../../utils/github/pullRequest/checksAndStatuses.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { fetchPr } from "../utils/fetchPr.ts";
import { getFailedOrWaitingChecksAndStatuses } from "../utils/getFailedOrWaitingChecksAndStatuses.ts";
import { calcAndUpdateChecksAndStatuses } from "./calcAndUpdateChecksAndStatuses.ts";

interface CatchUpMissedChecksOptions<EventName extends EventsWithRepository> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<EventName>;
  appContext: AppContext;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  shouldUpdateStatusCheckAndBodyProgress?: boolean;
}

/**
 * To call once the head is stored: the events of its checks find the pull
 * request by `headSha`, those received before are ignored. A check concluded
 * since the checks were read would otherwise stay as it was then.
 */
export const catchUpMissedChecks = async <
  EventName extends EventsWithRepository,
>({
  pullRequest,
  context,
  appContext,
  repoContext,
  reviewflowPrContext,
  shouldUpdateStatusCheckAndBodyProgress = true,
}: CatchUpMissedChecksOptions<EventName>): Promise<void> => {
  const { reviewflowPr } = reviewflowPrContext;
  const stored: ChecksAndStatuses = {
    checksConclusionRecord: reviewflowPr.checksConclusion ?? {},
    statusesConclusionRecord: reviewflowPr.statusesConclusion ?? {},
  };
  const current = await getChecksAndStatusesForPullRequest(
    context,
    pullRequest,
    { appContext, reviewflowPr },
  );
  if (isDeepStrictEqual(stored, current)) return;

  const checks = {
    checksConclusion: current.checksConclusionRecord,
    statusesConclusion: current.statusesConclusionRecord,
  };
  Object.assign(reviewflowPr, checks);
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: checks,
  });

  const isOutcomeUnchanged = isDeepStrictEqual(
    getFailedOrWaitingChecksAndStatuses(stored, repoContext),
    getFailedOrWaitingChecksAndStatuses(current, repoContext),
  );
  if (isOutcomeUnchanged) return;

  // its labels changed while the head was processed
  const updatedPullRequest = await fetchPr(context, pullRequest.number);
  if (updatedPullRequest.head.sha !== pullRequest.head.sha) return;

  await calcAndUpdateChecksAndStatuses(
    context,
    appContext,
    repoContext,
    updatedPullRequest,
    reviewflowPrContext,
    shouldUpdateStatusCheckAndBodyProgress,
  );
};
