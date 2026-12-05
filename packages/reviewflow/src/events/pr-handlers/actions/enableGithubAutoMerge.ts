import { GraphqlResponseError } from "@octokit/graphql";
import type { BasicUser } from "@reviewflow/core";
import type {
  EventsWithRepository,
  RepoContext,
  RescheduleTime,
} from "../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import {
  disableGithubAutoMergeMutation,
  enableGithubAutoMergeMutation,
} from "../../../utils/github/pullRequest/autoMerge.ts";
import type { AutoMergeRequest } from "../../../utils/github/pullRequest/autoMerge.ts";
import { refreshRepositorySettings } from "../../../utils/github/repo/refreshRepositorySettings.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import { createCommentOnce } from "../utils/createCommentOnce.ts";
import { createPrMinimumDataFromPr } from "../utils/createPrMinimumDataFromPr.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { getFailedChecksAndStatusesForMerge } from "../utils/getFailedChecksAndStatusesForMerge.ts";
import { createCommitMessage } from "./createCommitMessage.ts";
import { requestRestrictedApprovalReviewers } from "./requestRestrictedApprovalReviewers.ts";
import { parseBody } from "./utils/body/parseBody.ts";
import { checkIsMissingRestrictedApprobation } from "./utils/restrictedApprobation.ts";

function getGraphQLErrorMessages(err: unknown): string[] {
  if (!(err instanceof GraphqlResponseError)) return [];
  const errors = Array.isArray(err.errors) ? err.errors : [];
  return [err.message, ...errors.map((e) => e.message)].filter(Boolean);
}

function isPullRequestClosedGraphQLError(err: unknown): boolean {
  return getGraphQLErrorMessages(err).some((message) =>
    message.includes("Pull request is closed"),
  );
}

// the pull request can be merged (by github auto merge or by someone else) between the moment it
// was fetched and the mutation, so this is a race, not a failure to enable auto merge.
function isPullRequestAlreadyMergedGraphQLError(err: unknown): boolean {
  return getGraphQLErrorMessages(err).some((message) =>
    message.includes("Pull request is already merged"),
  );
}

function isAutoMergeNotAllowedGraphQLError(err: unknown): boolean {
  return getGraphQLErrorMessages(err).some((message) =>
    message.includes("Auto merge is not allowed for this repository"),
  );
}

// the mergeable_state read before the mutation can lag behind github's: a status published just
// before (reviewflow's own, on approval) leaves it "blocked" while github already sees the pull
// request as mergeable and refuses to enable auto merge on it.
function isPullRequestInCleanStatusGraphQLError(err: unknown): boolean {
  return getGraphQLErrorMessages(err).some((message) =>
    message.includes("is in clean status"),
  );
}

const autoMergeNotAllowedCommentMarker =
  "<!-- reviewflow-auto-merge-not-allowed -->";

export interface MergeOrEnableGithubAutoMergeResult {
  wasMerged: boolean;
  wasAlreadyMerged?: boolean;
  isRescheduled?: boolean;
  didFailedToEnableAutoMerge?: boolean;
  isWaitingForRestrictedApproval?: boolean;
  hasFailedChecks?: boolean;
  mergedRequest?: AutoMergeRequest;
}

// github computes mergeability lazily: reading it triggers the computation and returns
// "unknown" until it's done, so a cold read must be retried instead of ending the flow.
const maxUnknownMergeableStateRetries = 5;

export const mergeOrEnableGithubAutoMerge = async <
  EventName extends EventsWithRepository,
>(
  pullRequest: PullRequestWithDecentData,
  context: ProbotEvent<EventName>,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  user?: BasicUser,
  skipCheckMergeableState?: boolean,
  fromRescheduleTime?: RescheduleTime,
  fromRescheduleAttempt = 0,
): Promise<MergeOrEnableGithubAutoMergeResult> => {
  if (pullRequest.draft) {
    return {
      wasMerged: false,
      wasAlreadyMerged: false,
    };
  }
  if (pullRequest.merged_at) {
    return {
      wasMerged: false,
      wasAlreadyMerged: true,
    };
  }

  // if the pull request is closed (but not merged) we must not try to enable auto-merge
  if (pullRequest.state === "closed" || pullRequest.closed_at) {
    return {
      wasMerged: false,
      didFailedToEnableAutoMerge: true,
    };
  }

  // don't enable auto merge merge for forks unless there is a login
  if (!user || checkIfUserIsBot(repoContext, user)) {
    if (
      // oxlint-disable-next-line typescript/no-unnecessary-condition -- it seems base or head can be undefined
      pullRequest.head?.repo?.full_name !== pullRequest.base?.repo.full_name
    ) {
      return {
        wasMerged: false,
        didFailedToEnableAutoMerge: true,
      };
    }
  }

  if (
    repoContext.settings.defaultBranchProtectionRules?.requiresStatusChecks ===
      false ||
    repoContext.settings.allowAutoMerge === false ||
    repoContext.config.disableAutoMerge
  ) {
    return {
      wasMerged: false,
      didFailedToEnableAutoMerge: true,
    };
  }
  if (
    checkIsMissingRestrictedApprobation({
      restrictAutoMergeTo: repoContext.config.restrictAutoMergeTo,
      authorLogin: pullRequest.user?.login,
      approvedLogins: reviewflowPrContext.reviewflowPr.reviews.approved.map(
        (approval) => approval.login,
      ),
    })
  ) {
    await requestRestrictedApprovalReviewers(pullRequest, context, repoContext);

    return {
      wasMerged: false,
      isWaitingForRestrictedApproval: true,
    };
  }

  // a failed check keeps the pull request unmergeable: whatever unblocks it later (rerun, new
  // commit, ...) triggers its own reschedule, so there is nothing to reschedule here.
  const failedChecksAndStatuses = await getFailedChecksAndStatusesForMerge({
    pullRequest,
    context,
    repoContext,
    reviewflowPrContext,
  });

  if (failedChecksAndStatuses.length > 0) {
    context.log.info(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        failedChecksAndStatuses,
      },
      "mergeOrEnableGithubAutomerge: failed checks, not merging",
    );
    return {
      wasMerged: false,
      hasFailedChecks: true,
    };
  }

  const parsedBody = parseBody(
    reviewflowPrContext.commentBody,
    repoContext.config.prDefaultOptions,
  );
  const options = parsedBody.options || repoContext.config.prDefaultOptions;

  const [commitHeadline, commitBody] = createCommitMessage({
    pullRequest,
    parsedBody,
    options,
  });

  if (pullRequest.auto_merge) {
    if (
      pullRequest.auto_merge.commit_title !== commitHeadline ||
      pullRequest.auto_merge.commit_message !== commitBody
    ) {
      try {
        await disableGithubAutoMergeMutation(context, {
          pullRequestId: pullRequest.node_id,
        });
        await enableGithubAutoMergeMutation(context, {
          pullRequestId: pullRequest.node_id,
          mergeMethod: "SQUASH",
          commitHeadline,
          commitBody,
        });
      } catch (error) {
        if (isPullRequestAlreadyMergedGraphQLError(error)) {
          return {
            wasMerged: false,
            wasAlreadyMerged: true,
          };
        }
        throw error;
      }
    }
    return {
      wasMerged: false,
      mergedRequest: { enabledBy: pullRequest.auto_merge.enabled_by },
    };
  }

  if (
    !("mergeable_state" in pullRequest) ||
    pullRequest.mergeable_state === "unknown"
  ) {
    const mergeableStateLog =
      "mergeable_state" in pullRequest
        ? pullRequest.mergeable_state
        : "[missing]";
    const attempt = fromRescheduleAttempt + 1;

    if (attempt > maxUnknownMergeableStateRetries) {
      context.log.info(
        `mergeOrEnableGithubAutomerge mergeable_state is ${mergeableStateLog} after ${fromRescheduleAttempt} attempts, give up on rescheduling`,
      );
      return {
        wasMerged: false,
        isRescheduled: false,
      };
    }

    const rescheduleTime = fromRescheduleTime ? "long+timeout" : "short";
    context.log.info(
      `mergeOrEnableGithubAutomerge mergeable_state is ${mergeableStateLog}, rescheduling with ${rescheduleTime} (attempt ${attempt})`,
    );
    await repoContext.reschedule(
      context,
      createPrMinimumDataFromPr(pullRequest),
      rescheduleTime,
      user,
      attempt,
    );
    return {
      wasMerged: false,
      isRescheduled: true,
    };
  }

  const isBlocked = pullRequest.mergeable_state === "blocked";
  const isMergeableNow =
    pullRequest.mergeable_state === "clean" ||
    pullRequest.mergeable_state === "has_hooks" ||
    pullRequest.mergeable_state === "unstable";

  let triedToMerge = false;

  const mergeMergeablePullRequest = async (): Promise<
    MergeOrEnableGithubAutoMergeResult | undefined
  > => {
    // github refuses to enable auto merge when the pull request can already be merged,
    // so when reviewflow steps are not all passed there is nothing to do but wait
    if (skipCheckMergeableState) {
      await repoContext.reschedule(
        context,
        createPrMinimumDataFromPr(pullRequest),
        fromRescheduleTime === "long+timeout" ? "long+timeout" : "short",
        user,
      );
      return {
        wasMerged: false,
        isRescheduled: true,
      };
    }

    try {
      await context.octokit.rest.pulls.merge({
        merge_method: "squash",
        owner: pullRequest.base.repo.owner!.login,
        repo: pullRequest.base.repo.name,
        pull_number: pullRequest.number,
        commit_title: commitHeadline,
        commit_message: commitBody,
      });
      return {
        wasMerged: true,
      };
    } catch (error) {
      triedToMerge = true;
      context.log.error(
        {
          ...context.repo({
            issue_number: pullRequest.number,
          }),
          err: error,
        },
        "Could not automerge",
      );
      return undefined;
    }
  };

  if (isMergeableNow) {
    const mergeResult = await mergeMergeablePullRequest();
    if (mergeResult) return mergeResult;
  }

  try {
    /* Conditions:
Allow auto-merge enabled in settings.
The pull request base must have a branch protection rule with at least one requirement enabled.
The pull request must be in a state where requirements have not yet been satisfied. If the pull request can already be merged, attempting to enable auto-merge will fail.
*/
    const response = await enableGithubAutoMergeMutation(context, {
      pullRequestId: pullRequest.node_id,
      mergeMethod: "SQUASH",
      commitHeadline,
      commitBody,
    });
    return {
      wasMerged: false,
      mergedRequest:
        response.enablePullRequestAutoMerge.pullRequest.autoMergeRequest,
    };
  } catch (error) {
    if (isPullRequestAlreadyMergedGraphQLError(error)) {
      return {
        wasMerged: false,
        wasAlreadyMerged: true,
      };
    }

    if (isPullRequestClosedGraphQLError(error)) {
      return {
        wasMerged: false,
        didFailedToEnableAutoMerge: true,
      };
    }

    if (!triedToMerge && isPullRequestInCleanStatusGraphQLError(error)) {
      const mergeResult = await mergeMergeablePullRequest();
      if (mergeResult) return mergeResult;
    }

    // nothing reviewflow can do until the repository admin turns the setting on: refresh the
    // cached settings so the next pull requests skip auto merge, and tell the author once.
    if (isAutoMergeNotAllowedGraphQLError(error)) {
      await refreshRepositorySettings(context, repoContext);
      await createCommentOnce(context, {
        pullRequestNumber: pullRequest.number,
        marker: autoMergeNotAllowedCommentMarker,
        body: `${
          user?.login ? `@${user.login} ` : ""
        }Could not enable automerge: auto merge is not allowed on this repository. Enable "Allow auto-merge" in the repository settings (Settings > General > Pull Requests).`,
      });
      return {
        wasMerged: false,
        didFailedToEnableAutoMerge: true,
      };
    }

    context.log.error(
      {
        ...context.repo({
          issue_number: pullRequest.number,
        }),
        error,
      },
      `Could not enable automerge: ${(error as any)?.message}`,
    );

    if (isBlocked) {
      await repoContext.reschedule(
        context,
        createPrMinimumDataFromPr(pullRequest),
        "long+timeout",
        user,
      );
      return {
        wasMerged: false,
        isRescheduled: true,
      };
    }

    if (fromRescheduleTime) {
      if (triedToMerge) {
        context.octokit.rest.issues.createComment(
          context.repo({
            issue_number: pullRequest.number,
            body: `${
              user?.login ? `@${user.login} ` : ""
            }Could not automerge nor enable automerge`,
          }),
        );
      } else {
        context.octokit.rest.issues.createComment(
          context.repo({
            issue_number: pullRequest.number,
            body: `${
              user?.login ? `@${user.login} ` : ""
            }Could not enable automerge`,
          }),
        );
      }
    } else {
      await repoContext.reschedule(
        context,
        createPrMinimumDataFromPr(pullRequest),
        "short",
        user,
      );
    }
  }
  return {
    wasMerged: false,
    didFailedToEnableAutoMerge: triedToMerge,
  };
};

export const disableGithubAutoMerge = async <
  EventName extends EventsWithRepository,
>(
  pullRequest: PullRequestWithDecentData,
  context: ProbotEvent<EventName>,
  repoContext: RepoContext,
  reviewflowPrContext: ReviewflowPrContext,
  login?: string,
): Promise<boolean> => {
  try {
    /* Conditions:
Allow auto-merge enabled in settings.
The pull request base must have a branch protection rule with at least one requirement enabled.
The pull request must be in a state where requirements have not yet been satisfied. If the pull request can already be merged, attempting to enable auto-merge will fail.
*/
    const response = await disableGithubAutoMergeMutation(context, {
      pullRequestId: pullRequest.node_id,
    });
    return (
      response.disablePullRequestAutoMerge.pullRequest.autoMergeRequest === null
    );
  } catch (error) {
    context.log.error(
      {
        ...context.repo({
          issue_number: pullRequest.number,
        }),
        error,
      },
      "Could not disable automerge",
    );
    context.octokit.rest.issues.createComment(
      context.repo({
        issue_number: pullRequest.number,
        body: `${login ? `@${login} ` : ""}Could not disable automerge`,
      }),
    );
    return false;
  }
};
