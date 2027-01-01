import type { AppContext } from "../../../context/AppContext.ts";
import type { EventsWithRepository } from "../../../context/repoContext.ts";
import { findReplacedCheckRunKeys } from "../../../utils/github/pullRequest/checksAndStatuses.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";

interface ForgetReplacedCheckRunsOptions<
  EventName extends EventsWithRepository,
> {
  context: ProbotEvent<EventName>;
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
  /** the commit the stored checks are on */
  headSha: string;
}

/** whether stored checks were removed, see `findReplacedCheckRunKeys` */
export const forgetReplacedCheckRuns = async <
  EventName extends EventsWithRepository,
>({
  context,
  appContext,
  reviewflowPrContext: { reviewflowPr },
  headSha,
}: ForgetReplacedCheckRunsOptions<EventName>): Promise<boolean> => {
  const { checksConclusion } = reviewflowPr;
  if (!checksConclusion) return false;

  const replacedKeys = await findReplacedCheckRunKeys({
    context,
    appContext,
    reviewflowPr,
    headSha,
    checksConclusionRecord: checksConclusion,
  });
  if (replacedKeys.length === 0) return false;

  for (const key of replacedKeys) {
    // oxlint-disable-next-line typescript/no-dynamic-delete
    delete checksConclusion[key];
  }
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $unset: Object.fromEntries(
      replacedKeys.map((key) => [`checksConclusion.${key}`, true]),
    ) as any,
  });
  return true;
};
