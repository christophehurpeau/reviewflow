import type { ReviewflowPr } from "@reviewflow/core";
import type { UserRef } from "@reviewflow/modules";
import type { RepoContext } from "../../../../context/repoContext.ts";

/**
 * The bot asks no more by itself someone who declined, see `updateReviews`. To
 * call last, just before asking: a decline is stored by the webapp server
 * outside the lock of the pull request, before its request is removed, so the
 * one held in memory may miss it while GitHub no longer lists the request.
 */
export const excludeDeclinedReviewers = async (
  repoContext: RepoContext,
  reviewflowPr: ReviewflowPr,
  reviewers: UserRef[],
): Promise<UserRef[]> => {
  if (reviewers.length === 0) return [];
  const storedPr = await repoContext.appContext.mongoStores.prs.findByKey(
    reviewflowPr._id,
  );
  return reviewers.filter(({ id }) => !storedPr?.reviewDeclines?.[id]);
};
