import type {
  ApproveOnLabel,
  AutoApproveLabel,
  TeamRef,
} from "@reviewflow/modules";
import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext";
import type { RestEndpointMethodTypes } from "../../../octokit.ts";
import {
  areCommitsAllMadeByTrustedBots,
  checkIfIsThisBot,
  checkIfUserIsBot,
  checkIfUserIsTrustedBot,
} from "../../../utils/github/isBotUser.ts";
import { readCountedReviewerIds } from "../../../utils/github/pullRequest/countedApprovals.ts";
import { getReviewsState } from "../../../utils/github/pullRequest/reviews.ts";
import type { ProbotEvent } from "../../probot-types";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { readAutoApproveLabelIneligibilityReason } from "./readAutoApproveLabelIneligibility.ts";
import type { BotReviewEvent, BotReviewState } from "./utils/autoApproval.ts";
import {
  createAwaitingHumanReviewBody,
  decideBotReview,
  getAwaitingHumanReviewReason,
} from "./utils/autoApproval.ts";
import {
  getLabeledApproveOnLabelRules,
  getRepositoryApproveOnLabelRules,
} from "./utils/autoApproveLabel.ts";
import type { Pusher } from "./utils/autoApproveLabelChanges.ts";
import {
  formatNames,
  getHeadRefActivitiesIneligibilityReason,
  isTargetingDefaultBranch,
} from "./utils/autoApproveLabelChanges.ts";
import { readHeadRefActivities } from "./utils/readHeadRefActivities.ts";
import { readPullRequestCommits } from "./utils/readPullRequestCommits.ts";
import {
  hashAutoApproveLabelOption,
  readAutoApprovedHeadSha,
} from "./utils/restrictedApprobation.ts";

type PullRequestCommits =
  RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"];

const isTeamMember = (
  repoContext: RepoContext,
  userId: number,
  teams: TeamRef[],
): boolean =>
  repoContext
    .getGithubTeamIdsForUser(userId)
    .some((teamId) => teams.some(({ id }) => id === teamId));

// this bot's commits are the merges of the base branch it makes on
// `merge/update-branch`
const areCommitsAllMadeByTeamMembers = (
  repoContext: RepoContext,
  commits: PullRequestCommits,
  teams: TeamRef[],
): boolean =>
  commits.every(({ author }) => {
    const login = author?.login;
    if (!login) return false;
    return (
      checkIfIsThisBot({ login, type: author.type }) ||
      isTeamMember(repoContext, Number(author.id), teams)
    );
  });

interface ReadPushersIneligibilityReasonParams<
  Name extends EventsWithRepository,
> {
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  isAllowedPusher: (pusher: Pusher) => boolean;
  allowedPushers: string;
}

/**
 * A failure to read the pushes is a reason: the bot then waits for a human
 * review until the next event checks them again.
 */
const readPushersIneligibilityReason = async <
  Name extends EventsWithRepository,
>({
  context,
  pullRequest,
  isAllowedPusher,
  allowedPushers,
}: ReadPushersIneligibilityReasonParams<Name>): Promise<string | null> => {
  try {
    return getHeadRefActivitiesIneligibilityReason({
      activities: await readHeadRefActivities(context, {
        headRef: pullRequest.head.ref,
        headSha: pullRequest.head.sha,
      }),
      headSha: pullRequest.head.sha,
      isAllowedPusher,
      allowedPushers,
    });
  } catch (error) {
    context.log.error(
      { ...context.repo({ issue_number: pullRequest.number }), err: error },
      "syncAutoApproval: could not check the pushes to the branch",
    );
    return "the pushes to the branch could not be checked";
  }
};

interface ReadCommitAuthorsTeamsIneligibilityReasonParams<
  Name extends EventsWithRepository,
> {
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  repoContext: RepoContext;
  commits: PullRequestCommits;
  commitAuthorsTeams: TeamRef[];
}

const readCommitAuthorsTeamsIneligibilityReason = async <
  Name extends EventsWithRepository,
>({
  context,
  pullRequest,
  repoContext,
  commits,
  commitAuthorsTeams,
}: ReadCommitAuthorsTeamsIneligibilityReasonParams<Name>): Promise<
  string | null
> => {
  const teams = formatNames(commitAuthorsTeams.map(({ name }) => name));
  if (
    !areCommitsAllMadeByTeamMembers(repoContext, commits, commitAuthorsTeams)
  ) {
    return `commits not made by a member of the ${teams} team were pushed`;
  }
  return readPushersIneligibilityReason({
    context,
    pullRequest,
    isAllowedPusher: (pusher) =>
      checkIfIsThisBot(pusher) ||
      isTeamMember(repoContext, pusher.id, commitAuthorsTeams),
    allowedPushers: `a member of the ${teams} team`,
  });
};

interface ReadRestrictedRulesIneligibilityReasonParams<
  Name extends EventsWithRepository,
> extends Omit<
  ReadCommitAuthorsTeamsIneligibilityReasonParams<Name>,
  "commitAuthorsTeams"
> {
  rules: (ApproveOnLabel & { commitAuthorsTeams: TeamRef[] })[];
}

/** `null` once one rule holds, the reason of the first rule otherwise */
const readRestrictedRulesIneligibilityReason = async <
  Name extends EventsWithRepository,
>({
  rules,
  ...params
}: ReadRestrictedRulesIneligibilityReasonParams<Name>): Promise<
  string | null
> => {
  let firstReason: string | null = null;
  for (const { commitAuthorsTeams } of rules) {
    const reason = await readCommitAuthorsTeamsIneligibilityReason({
      ...params,
      commitAuthorsTeams,
    });
    if (reason === null) return null;
    firstReason ??= reason;
  }
  return firstReason;
};

const isRestrictedRule = (
  rule: ApproveOnLabel,
): rule is ApproveOnLabel & { commitAuthorsTeams: TeamRef[] } =>
  rule.commitAuthorsTeams !== undefined;

interface ReadBotPullRequestIneligibilityReasonParams<
  Name extends EventsWithRepository,
> {
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  repoContext: RepoContext;
  commits: PullRequestCommits;
}

/**
 * Any bot is not trusted to push: a writer can push through one, such as
 * `github-actions[bot]` from a workflow of their own branch.
 */
const readBotPullRequestIneligibilityReason = async <
  Name extends EventsWithRepository,
>({
  context,
  pullRequest,
  repoContext,
  commits,
}: ReadBotPullRequestIneligibilityReasonParams<Name>): Promise<
  string | null
> => {
  if (!areCommitsAllMadeByTrustedBots(repoContext, commits)) {
    return "commits not made by a bot were pushed";
  }
  const author = pullRequest.user;
  if (!author || !checkIfUserIsTrustedBot(repoContext, author)) {
    return "the pull request was not opened by a bot the label approves";
  }
  return readPushersIneligibilityReason({
    context,
    pullRequest,
    isAllowedPusher: (pusher) =>
      pusher.login === author.login || checkIfIsThisBot(pusher),
    allowedPushers: formatNames([author.login]),
  });
};

interface SyncAutoApprovalParams<Name extends EventsWithRepository> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<Name>;
  repoContext: RepoContext;
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
  /** true only for the event that makes the bot approve in the first place */
  canStartApproving?: boolean;
}

interface PersistAutoApprovedHeadShaParams {
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
  autoApprovedHeadSha: string | undefined;
  autoApproveLabel: AutoApproveLabel;
}

const persistAutoApprovedHeadSha = async ({
  appContext,
  reviewflowPrContext: { reviewflowPr },
  autoApprovedHeadSha,
  autoApproveLabel,
}: PersistAutoApprovedHeadShaParams): Promise<void> => {
  const autoApprovedOption =
    autoApprovedHeadSha === undefined
      ? undefined
      : hashAutoApproveLabelOption(autoApproveLabel);
  if (
    reviewflowPr.autoApprovedHeadSha === autoApprovedHeadSha &&
    reviewflowPr.autoApprovedOption === autoApprovedOption
  ) {
    return;
  }
  reviewflowPr.autoApprovedHeadSha = autoApprovedHeadSha;
  reviewflowPr.autoApprovedOption = autoApprovedOption;
  await appContext.mongoStores.prs.partialUpdateOne(
    reviewflowPr,
    autoApprovedHeadSha === undefined
      ? { $unset: { autoApprovedHeadSha: true, autoApprovedOption: true } }
      : { $set: { autoApprovedHeadSha, autoApprovedOption } },
  );
};

interface PersistAutoApproveLabelCheckedHeadShaParams {
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
  headSha: string;
}

const persistAutoApproveLabelCheckedHeadSha = async ({
  appContext,
  reviewflowPrContext: { reviewflowPr },
  headSha,
}: PersistAutoApproveLabelCheckedHeadShaParams): Promise<void> => {
  if (reviewflowPr.autoApproveLabelCheckedHeadSha === headSha) return;
  reviewflowPr.autoApproveLabelCheckedHeadSha = headSha;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { autoApproveLabelCheckedHeadSha: headSha },
  });
};

interface DismissOwnReviewParams<Name extends EventsWithRepository> {
  context: ProbotEvent<Name>;
  pullRequest: PullRequestWithDecentData;
  reason: string;
}

/**
 * Dismisses the bot's last decision. Returns false when github refuses it, as
 * a branch protection restricting who dismisses reviews does: its request for
 * changes then stays, for a person to dismiss.
 */
const dismissOwnReview = async <Name extends EventsWithRepository>({
  context,
  pullRequest,
  reason,
}: DismissOwnReviewParams<Name>): Promise<boolean> => {
  const reviews = await context.octokit.paginate(
    context.octokit.rest.pulls.listReviews,
    context.repo({ pull_number: pullRequest.number }),
  );
  const ownDecision = reviews.findLast(
    (review) =>
      review.user !== null &&
      checkIfIsThisBot(review.user) &&
      (review.state === "APPROVED" || review.state === "CHANGES_REQUESTED"),
  );
  if (!ownDecision) return false;
  try {
    await context.octokit.rest.pulls.dismissReview(
      context.repo({
        pull_number: pullRequest.number,
        review_id: Number(ownDecision.id),
        message: `A human approval stands alone: ${reason}.`,
      }),
    );
    return true;
  } catch (error) {
    context.log.error(
      { ...context.repo({ issue_number: pullRequest.number }), err: error },
      "syncAutoApproval: could not dismiss its own review",
    );
    return false;
  }
};

/**
 * Keeps the bot's automatic approval in line with the pull request: once what
 * made it approve no longer holds, it requests changes, waiting for a human
 * review; once that holds again, it approves again. A human approval in the
 * meantime makes it dismiss its own review rather than approve, so that only
 * the human approval counts. Returns the review it submitted or dismissed, if
 * any.
 */
export const syncAutoApproval = async <Name extends EventsWithRepository>({
  pullRequest,
  context,
  repoContext,
  appContext,
  reviewflowPrContext,
  canStartApproving = false,
}: SyncAutoApprovalParams<Name>): Promise<BotReviewEvent | null> => {
  const isFromFork =
    pullRequest.head.repo?.full_name !== pullRequest.base.repo.full_name;
  if (pullRequest.state !== "open" || isFromFork) return null;

  const reviewsState = await getReviewsState(context, pullRequest);
  const reviewers = reviewsState.reviewersWithState.map(
    ({ type, ...reviewer }) => ({
      ...reviewer,
      type: type ?? undefined,
    }),
  );
  const botState = reviewers.find((reviewer) => checkIfIsThisBot(reviewer))
    ?.state as BotReviewState | undefined;

  if (botState === undefined && !canStartApproving) return null;

  const countedReviewerIds = await readCountedReviewerIds({
    context,
    repoContext,
    reviewsState,
  });
  const hasHumanApproval = reviewers.some(
    (reviewer) =>
      reviewer.state === "APPROVED" &&
      countedReviewerIds.has(reviewer.id) &&
      !checkIfUserIsBot(repoContext, reviewer),
  );

  const labelNames = pullRequest.labels.map((label) => label.name);
  const autoApproveLabelName = repoContext.labels["review/auto-approve"]?.name;
  const hasAutoApproveLabel =
    autoApproveLabelName !== undefined &&
    labelNames.includes(autoApproveLabelName);

  const { approveOnLabel, autoApproveLabel } = repoContext.options;
  const repositoryId = repoContext.repoEmbed.id;
  const approveOnLabelRules = getRepositoryApproveOnLabelRules(
    approveOnLabel,
    repositoryId,
  );
  const labeledRules = getLabeledApproveOnLabelRules(
    approveOnLabelRules,
    labelNames,
  );
  const hasApproveOnLabel = labeledRules.length > 0;
  const restrictedRules = labeledRules.every(isRestrictedRule)
    ? labeledRules
    : [];
  const hasRestrictedApproveOnLabel = restrictedRules.length > 0;

  const isAutoApproveLabelChecked =
    hasAutoApproveLabel && autoApproveLabel !== undefined;
  const isBotPullRequestChecked =
    hasAutoApproveLabel && !isAutoApproveLabelChecked && !hasApproveOnLabel;
  const commits =
    isBotPullRequestChecked || hasRestrictedApproveOnLabel
      ? await readPullRequestCommits(context, pullRequest)
      : [];

  const headSha = pullRequest.head.sha;
  const autoApproveLabelIneligibilityReason = await (async () => {
    if (!isAutoApproveLabelChecked) return undefined;
    if (
      readAutoApprovedHeadSha(
        reviewflowPrContext.reviewflowPr,
        autoApproveLabel,
      ) === headSha &&
      isTargetingDefaultBranch(pullRequest.base)
    ) {
      return null;
    }
    return readAutoApproveLabelIneligibilityReason({
      context,
      pullRequest,
      autoApproveLabel,
    });
  })();

  // these rules trust the pushes of this bot, merges of reviewed code
  const otherBaseReason = reviewflowPrContext.reviewflowPr.hasMergedOtherBase
    ? "another branch than the default one was merged into this pull request"
    : null;
  const commitAuthorsTeamsIneligibilityReason = hasRestrictedApproveOnLabel
    ? (otherBaseReason ??
      (await readRestrictedRulesIneligibilityReason({
        context,
        pullRequest,
        repoContext,
        commits,
        rules: restrictedRules,
      })))
    : null;
  const botPullRequestIneligibilityReason = isBotPullRequestChecked
    ? (otherBaseReason ??
      (await readBotPullRequestIneligibilityReason({
        context,
        pullRequest,
        repoContext,
        commits,
      })))
    : null;

  const awaitingHumanReviewReason = getAwaitingHumanReviewReason({
    approveOnLabelRules,
    labelNames,
    autoApproveLabelName,
    botPullRequestIneligibilityReason,
    autoApproveLabelIneligibilityReason,
    commitAuthorsTeamsIneligibilityReason,
  });

  const event = decideBotReview({
    botState,
    canStartApproving,
    hasHumanApproval,
    awaitingHumanReviewReason,
  });

  if (autoApproveLabelIneligibilityReason !== undefined) {
    await persistAutoApproveLabelCheckedHeadSha({
      appContext,
      reviewflowPrContext,
      headSha,
    });
  }

  if (autoApproveLabel !== undefined) {
    // persisted before the review, whose event reads it to update the status
    await persistAutoApprovedHeadSha({
      appContext,
      reviewflowPrContext,
      autoApproveLabel,
      autoApprovedHeadSha:
        autoApproveLabelIneligibilityReason === null ? headSha : undefined,
    });
  }

  if (event === "DISMISS") {
    const isDismissed = await dismissOwnReview({
      context,
      pullRequest,
      reason: awaitingHumanReviewReason!,
    });
    if (isDismissed) return event;
    if (botState !== "APPROVED") return null;
  }

  // on the commit checked above: github would attach it to a newer head
  if (event === "APPROVE") {
    await context.octokit.rest.pulls.createReview(
      context.pullRequest({ event: "APPROVE", commit_id: headSha }),
    );
    return event;
  }
  if (event === null) return null;

  // also when its approval could not be dismissed: it must not count any more
  await context.octokit.rest.pulls.createReview(
    context.pullRequest({
      event: "REQUEST_CHANGES",
      commit_id: headSha,
      body: createAwaitingHumanReviewBody(awaitingHumanReviewReason!),
    }),
  );
  return "REQUEST_CHANGES";
};
