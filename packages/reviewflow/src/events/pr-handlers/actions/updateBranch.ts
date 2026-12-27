import type { EmitterWebhookEventName } from "@octokit/webhooks";
import type { ReviewflowPr } from "@reviewflow/core";
import type { AppContext } from "../../../context/AppContext.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import { isTargetingDefaultBranch } from "./utils/autoApproveLabelChanges.ts";
import { createCommentOrLog } from "./utils/createCommentOrLog.ts";
import { recordPush } from "./utils/pushes.ts";

interface UpdateBranchOptions<Name extends EmitterWebhookEventName> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<Name>;
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
  requester: { id: number | bigint; login: string };
}

/** before the merge, whose push event reads it */
const recordMergeOfOtherBase = async ({
  appContext,
  reviewflowPr,
  requester,
}: Pick<
  UpdateBranchOptions<EmitterWebhookEventName>,
  "appContext" | "requester" | "reviewflowPr"
>): Promise<void> => {
  await recordPush({
    appContext,
    reviewflowPr,
    push: { userId: Number(requester.id), at: new Date() },
  });
  if (reviewflowPr.hasMergedOtherBase) return;
  reviewflowPr.hasMergedOtherBase = true;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { hasMergedOtherBase: true },
  });
};

export const updateBranch = async <Name extends EmitterWebhookEventName>({
  pullRequest,
  context,
  appContext,
  reviewflowPr,
  requester,
}: UpdateBranchOptions<Name>): Promise<boolean> => {
  const { login } = requester;
  const repo = pullRequest.head.repo;
  if (!repo) return false;

  if (pullRequest.head.ref === repo.default_branch) {
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `@${login} Could not update branch: \`${pullRequest.head.ref}\` is the default branch, reviewflow does not push to it.`,
    });
    return false;
  }

  context.log.info(
    {
      head: pullRequest.head.ref,
      base: pullRequest.base.ref,
    },
    "update branch",
  );

  if (!isTargetingDefaultBranch(pullRequest.base)) {
    await recordMergeOfOtherBase({ appContext, reviewflowPr, requester });
  }

  const result = await context.octokit.rest.repos
    .merge({
      owner: repo.owner!.login,
      repo: repo.name,
      head: pullRequest.base.ref,
      base: pullRequest.head.ref,
    })
    .catch((error: unknown) => ({ error }) as any);

  context.log.info(
    {
      status: result.status,
      sha: result.data?.sha,
      error: result.error,
    },
    "update branch result",
  );

  if (result.status === 204 || result.error?.status === 204) {
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `@${login} Could not update branch: base already contains the head, nothing to merge.`,
    });
    return true;
  } else if (result.status === 409 || result.error?.status === 409) {
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `@${login} Could not update branch: merge conflict. Please resolve manually.`,
    });
    return false;
  } else if (!result?.data?.sha) {
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `@${login} Could not update branch ${
        result?.error?.response?.data?.message ??
        `(unknown error${
          result?.error.status ? `, status = ${result.error.status}` : ""
        })`
      }.`,
    });
    return false;
  } else {
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `@${login} Branch updated: ${result.data.sha}`,
    });
  }
  return true;
};
