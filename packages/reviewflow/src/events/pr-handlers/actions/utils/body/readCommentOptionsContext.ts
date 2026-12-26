import type { RepoContext } from "../../../../../context/repoContext.ts";
import type { PullRequestWithDecentData } from "../../../utils/PullRequestData.ts";
import { checkIfMergedBySelf } from "../mergeBy.ts";
import type { CommentOptionsContext } from "./prOptions.ts";

export const readCommentOptionsContext = async (
  repoContext: RepoContext,
  {
    user,
    closed_at: closedAt,
  }: Pick<PullRequestWithDecentData, "closed_at" | "user">,
): Promise<CommentOptionsContext> => ({
  disableAutoMerge: repoContext.options.disableAutoMerge,
  labels: repoContext.options.labels,
  isMergedByAuthor: !!user && (await checkIfMergedBySelf(repoContext, user)),
  isPullRequestClosed: !!closedAt,
});
