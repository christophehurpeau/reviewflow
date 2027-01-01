import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";

/** statuses and checks are on a commit, which several pull requests can share */
export const checkIsHeadOfAnotherPullRequest = async (
  appContext: AppContext,
  { _id, repo }: ReviewflowPr,
  headSha: string,
): Promise<boolean> =>
  (await appContext.mongoStores.prs.findOne({
    "repo.id": repo.id,
    headSha,
    isClosed: false,
    _id: { $ne: _id },
  })) !== undefined;
