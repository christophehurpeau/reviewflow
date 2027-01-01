import type { AppContext } from "../../../context/AppContext.ts";
import type { EventsWithRepository } from "../../../context/repoContext.ts";
import { getChecksAndStatusesForPullRequest } from "../../../utils/github/pullRequest/checksAndStatuses.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";

interface ReadMissingChecksOptions<EventName extends EventsWithRepository> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<EventName>;
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
}

/**
 * A pull request met for the first time by this event has no checks stored,
 * which would read as passed. Its head is stored with them: the events of its
 * checks are ignored without it.
 */
export const readMissingChecks = async <
  EventName extends EventsWithRepository,
>({
  pullRequest,
  context,
  appContext,
  reviewflowPrContext: { reviewflowPr },
}: ReadMissingChecksOptions<EventName>): Promise<void> => {
  if (reviewflowPr.checksConclusion && reviewflowPr.statusesConclusion) return;

  const headSha = reviewflowPr.headSha ?? pullRequest.head.sha;
  if (headSha !== pullRequest.head.sha) return;

  const { checksConclusionRecord, statusesConclusionRecord } =
    await getChecksAndStatusesForPullRequest(context, pullRequest, {
      appContext,
      reviewflowPr,
    });
  const checks = {
    headSha,
    checksConclusion: checksConclusionRecord,
    statusesConclusion: statusesConclusionRecord,
  };
  Object.assign(reviewflowPr, checks);
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: checks,
  });
};
