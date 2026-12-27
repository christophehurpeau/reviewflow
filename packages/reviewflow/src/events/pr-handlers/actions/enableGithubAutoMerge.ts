import { GraphqlResponseError } from "@octokit/graphql";
import type { BasicUser, CommitCoAuthor } from "@reviewflow/core";
import type {
  EventsWithRepository,
  RepoContext,
  RescheduleTime,
} from "../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../utils/github/isBotUser.ts";
import {
  checkIsAutoMergeEnabledByThisBot,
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
import { createCommitMessageFromCommentBody } from "./createCommitMessage.ts";
import type { MergeBySelfRefusal } from "./refuseAutoMergeRequest.ts";
import { refuseAutoMergeRequest } from "./refuseAutoMergeRequest.ts";
import { requestRestrictedApprovalReviewers } from "./requestRestrictedApprovalReviewers.ts";
import { checkIsAutoApproveLabelPullRequest } from "./syncAutoApprovalReviewRequests.ts";
import { isTargetingDefaultBranch } from "./utils/autoApproveLabelChanges.ts";
import { isSettingsLastUpdatedExpired } from "./utils/body/repositorySettings.ts";
import {
  formatCoAuthorTrailers,
  getSquashCoAuthors,
} from "./utils/commitCoAuthors.ts";
import { createCommentOrLog } from "./utils/createCommentOrLog.ts";
import hasLabelInPR from "./utils/labels/hasLabelInPR.ts";
import {
  checkIfIsHuman,
  checkIfMergedBySelf,
  findLastHumanApprover,
} from "./utils/mergeBy.ts";
import {
  checkIsAutoApprovedForHead,
  checkIsMissingRestrictedApprobation,
  readAutoApprovedHeadSha,
  toApprovals,
} from "./utils/restrictedApprobation.ts";
import { calcCodeReviewStep } from "./utils/steps/codeReviewStep.ts";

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

// the head moved between the moment the pull request was read and the mutation: the push has its
// own event, which decides for the new head.
function isHeadMovedGraphQLError(err: unknown): boolean {
  return getGraphQLErrorMessages(err).some((message) =>
    message.includes("expected head oid does not match the current head oid"),
  );
}

const autoMergeNotAllowedCommentMarker =
  "<!-- reviewflow-auto-merge-not-allowed -->";

export interface MergeOrEnableGithubAutoMergeResult {
  wasMerged: boolean;
  /** the person deciding merges themselves: reviewflow did not act in its name */
  wasRefused?: boolean;
  wasAlreadyMerged?: boolean;
  isRescheduled?: boolean;
  didFailedToEnableAutoMerge?: boolean;
  isWaitingForRestrictedApproval?: boolean;
  isWaitingForApproval?: boolean;
  hasFailedChecks?: boolean;
  mergedRequest?: AutoMergeRequest;
}

type GithubAutoMerge = NonNullable<PullRequestWithDecentData["auto_merge"]>;

interface CheckIsAutoMergeConformingOptions {
  autoMerge: GithubAutoMerge;
  pullRequest: PullRequestWithDecentData;
  commitMessage: [string, string];
  coAuthors: readonly CommitCoAuthor[] | undefined;
}

/**
 * An auto-merge enabled without a commit title gets github's default one. The
 * body is compared only when reviewflow has commit notes: otherwise github's
 * default body (the list of commits, then the co-authors it credits itself)
 * would make every auto-merge enabled from github non conforming.
 */
const checkIsAutoMergeConforming = ({
  autoMerge,
  pullRequest,
  commitMessage: [commitHeadline, commitBody],
  coAuthors,
}: CheckIsAutoMergeConformingOptions): boolean => {
  const commitTitle: string | null = autoMerge.commit_title;
  const githubDefaultCommitTitle = `${pullRequest.title} (#${pullRequest.number})`;
  const hasCommitNotes = commitBody !== formatCoAuthorTrailers(coAuthors);
  return (
    autoMerge.merge_method === "squash" &&
    (commitTitle ?? githubDefaultCommitTitle) === commitHeadline &&
    (!hasCommitNotes || autoMerge.commit_message === commitBody)
  );
};

interface MergeBySelfDecision {
  refusal: MergeBySelfRefusal;
  login: string;
  shouldKeepRequest: boolean;
}

interface FindMergeBySelfDecisionOptions {
  pullRequest: PullRequestWithDecentData;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
}

const checkIsPullRequestFromBot = (
  repoContext: RepoContext,
  pullRequest: PullRequestWithDecentData,
): boolean =>
  !!pullRequest.user && !checkIfIsHuman(repoContext, pullRequest.user);

/**
 * A pull request labeled before `autoMergeRequestedBy` existed has no
 * requester: it keeps being merged by reviewflow. On a bot pull request, the
 * last human approver decides; with reviewflow's approval only, nobody does.
 */
const findMergeBySelfDecision = async ({
  pullRequest,
  repoContext,
  reviewflowPrContext,
}: FindMergeBySelfDecisionOptions): Promise<
  MergeBySelfDecision | undefined
> => {
  const { reviewflowPr } = reviewflowPrContext;

  if (checkIsPullRequestFromBot(repoContext, pullRequest)) {
    const approver = findLastHumanApprover(repoContext, reviewflowPr);
    if (!approver || !(await checkIfMergedBySelf(repoContext, approver))) {
      return undefined;
    }
    return {
      refusal: "approved",
      login: approver.login,
      shouldKeepRequest: true,
    };
  }

  const requester = reviewflowPr.autoMergeRequestedBy;
  if (!requester || !(await checkIfMergedBySelf(repoContext, requester))) {
    return undefined;
  }
  return {
    refusal: "requested",
    login: requester.login,
    shouldKeepRequest: false,
  };
};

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

  // a push not handled yet (by a reschedule or another event running before
  // it): its own event decides whether the request still holds for this head,
  // see endAutoMergeRequestOnChangeWithoutWriteAccess
  const storedHeadSha = reviewflowPrContext.reviewflowPr.headSha;
  if (storedHeadSha && storedHeadSha !== pullRequest.head.sha) {
    context.log.info(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        storedHeadSha,
        headSha: pullRequest.head.sha,
      },
      "mergeOrEnableGithubAutomerge: push not handled yet, leaving the head to its event",
    );
    return { wasMerged: false };
  }

  // same for a base branch switched since the request
  const requestedBaseRef =
    reviewflowPrContext.reviewflowPr.autoMergeRequestedBy?.baseRef;
  if (requestedBaseRef && requestedBaseRef !== pullRequest.base.ref) {
    context.log.info(
      {
        ...context.repo({ issue_number: pullRequest.number }),
        requestedBaseRef,
        baseRef: pullRequest.base.ref,
      },
      "mergeOrEnableGithubAutomerge: automerge was requested for another base branch",
    );
    return { wasMerged: false };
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
    repoContext.options.disableAutoMerge
  ) {
    return {
      wasMerged: false,
      didFailedToEnableAutoMerge: true,
    };
  }
  const { approved } = reviewflowPrContext.reviewflowPr.reviews;
  const approvedLogins = approved.map((approval) => approval.login);
  if (
    checkIsMissingRestrictedApprobation({
      restrictAutoMergeTo: repoContext.options.restrictAutoMergeTo,
      authorId: pullRequest.user ? Number(pullRequest.user.id) : undefined,
      approvals: toApprovals(reviewflowPrContext.reviewflowPr.reviews),
      lastPushes: reviewflowPrContext.reviewflowPr.lastPushes,
      isAutoApprovedForHead: checkIsAutoApprovedForHead({
        hasAutoApproveLabelConfig:
          repoContext.options.autoApproveLabel !== undefined,
        hasAutoApproveLabel: hasLabelInPR(
          pullRequest.labels,
          repoContext.labels["review/auto-approve"],
        ),
        isTargetingDefaultBranch: isTargetingDefaultBranch(pullRequest.base),
        autoApprovedHeadSha: readAutoApprovedHeadSha(
          reviewflowPrContext.reviewflowPr,
          repoContext.options.autoApproveLabel,
        ),
        headSha: pullRequest.head.sha,
        approvedLogins,
      }),
    })
  ) {
    // enabled while the approbation still held: github would merge without it
    if (checkIsAutoMergeEnabledByThisBot(pullRequest)) {
      await disableGithubAutoMergeMutation(context, {
        pullRequestId: pullRequest.node_id,
      });
    }

    if (!checkIsAutoApproveLabelPullRequest(repoContext, pullRequest)) {
      await requestRestrictedApprovalReviewers({
        pullRequest,
        context,
        repoContext,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
      });
    }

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

  const coAuthors = getSquashCoAuthors({
    repoContext,
    pullRequestAuthor: pullRequest.user,
    reviewflowPr: reviewflowPrContext.reviewflowPr,
  });
  const commitMessage = createCommitMessageFromCommentBody({
    pullRequest,
    commentBody: reviewflowPrContext.commentBody,
    defaultOptions: repoContext.options.prDefaultOptions,
    coAuthors,
  });
  const [commitHeadline, commitBody] = commitMessage;

  if (pullRequest.auto_merge) {
    const enabledBy = pullRequest.auto_merge.enabled_by;
    if (enabledBy && (await checkIfMergedBySelf(repoContext, enabledBy))) {
      if (
        !checkIsAutoMergeConforming({
          autoMerge: pullRequest.auto_merge,
          pullRequest,
          commitMessage,
          coAuthors,
        })
      ) {
        try {
          await disableGithubAutoMergeMutation(context, {
            pullRequestId: pullRequest.node_id,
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
        await refuseAutoMergeRequest({
          pullRequest,
          context,
          repoContext,
          reviewflowPrContext,
          refusal: "auto-merge-not-conforming",
          login: enabledBy.login,
          commitMessage,
          shouldKeepRequest: checkIsPullRequestFromBot(
            repoContext,
            pullRequest,
          ),
        });
        return { wasMerged: false, wasRefused: true };
      }
    } else if (
      pullRequest.auto_merge.commit_title !== commitHeadline ||
      pullRequest.auto_merge.commit_message !== commitBody
    ) {
      try {
        await disableGithubAutoMergeMutation(context, {
          pullRequestId: pullRequest.node_id,
        });
        await enableGithubAutoMergeMutation(context, {
          pullRequestId: pullRequest.node_id,
          expectedHeadOid: pullRequest.head.sha,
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
        if (isHeadMovedGraphQLError(error)) return { wasMerged: false };
        throw error;
      }
    }
    return {
      wasMerged: false,
      mergedRequest: { enabledBy },
    };
  }

  // the approver decides who merges a bot pull request, so neither a merge nor
  // an auto-merge in reviewflow's name may come before their approval
  if (
    checkIsPullRequestFromBot(repoContext, pullRequest) &&
    calcCodeReviewStep({ repoContext, pullRequest, reviewflowPrContext })
      .isMissingApprobation
  ) {
    return {
      wasMerged: false,
      isWaitingForApproval: true,
    };
  }

  const mergeBySelfDecision = await findMergeBySelfDecision({
    pullRequest,
    repoContext,
    reviewflowPrContext,
  });
  if (mergeBySelfDecision) {
    await refuseAutoMergeRequest({
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
      ...mergeBySelfDecision,
      commitMessage,
    });
    return { wasMerged: false, wasRefused: true };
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
      // rescheduling from a reschedule would loop: the event completing the
      // steps (a review, a check) tries again
      if (fromRescheduleTime) return { wasMerged: false };
      await repoContext.reschedule(
        context,
        createPrMinimumDataFromPr(pullRequest),
        "short",
        user,
      );
      return {
        wasMerged: false,
        isRescheduled: true,
      };
    }

    // turning auto-merge off sends no event: a merge, unlike an auto-merge, is
    // not refused by github
    if (isSettingsLastUpdatedExpired(repoContext.settings)) {
      const { allowAutoMerge } = await refreshRepositorySettings(
        context,
        repoContext,
      );
      if (!allowAutoMerge) {
        return { wasMerged: false, didFailedToEnableAutoMerge: true };
      }
    }

    try {
      await context.octokit.rest.pulls.merge({
        merge_method: "squash",
        owner: pullRequest.base.repo.owner!.login,
        repo: pullRequest.base.repo.name,
        pull_number: pullRequest.number,
        sha: pullRequest.head.sha,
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
      expectedHeadOid: pullRequest.head.sha,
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

    if (isHeadMovedGraphQLError(error)) return { wasMerged: false };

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
        await createCommentOrLog(context, {
          pullRequestNumber: pullRequest.number,
          body: `${
            user?.login ? `@${user.login} ` : ""
          }Could not automerge nor enable automerge`,
        });
      } else {
        await createCommentOrLog(context, {
          pullRequestNumber: pullRequest.number,
          body: `${
            user?.login ? `@${user.login} ` : ""
          }Could not enable automerge`,
        });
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
    await createCommentOrLog(context, {
      pullRequestNumber: pullRequest.number,
      body: `${login ? `@${login} ` : ""}Could not disable automerge`,
    });
    return false;
  }
};
