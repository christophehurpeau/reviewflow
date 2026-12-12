import type { AppContext } from "../../../context/AppContext.ts";
import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext";
import type { RestEndpointMethodTypes } from "../../../octokit.ts";
import {
  areCommitsAllMadeByBots,
  checkIfIsThisBot,
  checkIfUserIsBot,
} from "../../../utils/github/isBotUser.ts";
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
import { isApproveOnLabel } from "./utils/autoApproveLabel.ts";
import { isTargetingDefaultBranch } from "./utils/autoApproveLabelChanges.ts";
import { readPullRequestCommits } from "./utils/readPullRequestCommits.ts";

type PullRequestCommits =
  RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"];

// this bot's commits are the merges of the base branch it makes on
// `merge/update-branch`
const areCommitsAllMadeByTeamMembers = (
  repoContext: RepoContext,
  commits: PullRequestCommits,
  teamNames: string[],
): boolean =>
  commits.every(({ author }) => {
    const login = author?.login;
    if (!login) return false;
    return (
      checkIfIsThisBot({ login, type: author.type }) ||
      repoContext
        .getTeamsForLogin(login)
        .some((teamName) => teamNames.includes(teamName))
    );
  });

// the bot's approval counts toward required reviews: an approval from someone
// who cannot write to the repository must not turn into one
const TRUSTED_AUTHOR_ASSOCIATIONS = new Set([
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
]);

const isTrustedAuthorAssociation = (
  authorAssociation: string | undefined,
): boolean =>
  authorAssociation !== undefined &&
  TRUSTED_AUTHOR_ASSOCIATIONS.has(authorAssociation);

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
}

const persistAutoApprovedHeadSha = async ({
  appContext,
  reviewflowPrContext: { reviewflowPr },
  autoApprovedHeadSha,
}: PersistAutoApprovedHeadShaParams): Promise<void> => {
  if (reviewflowPr.autoApprovedHeadSha === autoApprovedHeadSha) return;
  reviewflowPr.autoApprovedHeadSha = autoApprovedHeadSha;
  await appContext.mongoStores.prs.partialUpdateOne(
    reviewflowPr,
    autoApprovedHeadSha === undefined
      ? { $unset: { autoApprovedHeadSha: true } }
      : { $set: { autoApprovedHeadSha } },
  );
};

/**
 * Keeps the bot's automatic approval in line with the pull request: once what
 * made it approve no longer holds, it requests changes, waiting for a human
 * review; once that holds again or a human approves, it approves again.
 * Returns the review it submitted, if any.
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

  const { reviewersWithState } = await getReviewsState(context, pullRequest);
  const reviewers = reviewersWithState.map(({ type, ...reviewer }) => ({
    ...reviewer,
    type: type ?? undefined,
  }));
  const botState = reviewers.find((reviewer) => checkIfIsThisBot(reviewer))
    ?.state as BotReviewState | undefined;

  if (botState === undefined && !canStartApproving) return null;

  const hasHumanApproval = reviewers.some(
    (reviewer) =>
      reviewer.state === "APPROVED" &&
      isTrustedAuthorAssociation(reviewer.authorAssociation) &&
      !checkIfUserIsBot(repoContext, reviewer),
  );

  const labelNames = pullRequest.labels.map((label) => label.name);
  const autoApproveLabelName = repoContext.labels["review/auto-approve"]?.name;
  const hasAutoApproveLabel =
    autoApproveLabelName !== undefined &&
    labelNames.includes(autoApproveLabelName);

  const { approveOnLabel } = repoContext.config;
  const repositoryName = repoContext.repoEmbed.name;
  const commitAuthorsTeams = approveOnLabel?.commitAuthorsTeams;
  const hasRestrictedApproveOnLabel =
    commitAuthorsTeams !== undefined &&
    labelNames.some((labelName) =>
      isApproveOnLabel({ approveOnLabel, labelName, repositoryName }),
    );

  const autoApproveLabelConfig = repoContext.config.autoApproveLabel;
  const isAutoApproveLabelChecked =
    hasAutoApproveLabel && autoApproveLabelConfig !== undefined;
  const commits =
    (hasAutoApproveLabel && !isAutoApproveLabelChecked) ||
    hasRestrictedApproveOnLabel
      ? await readPullRequestCommits(context, pullRequest)
      : [];

  const headSha = pullRequest.head.sha;
  const autoApproveLabelIneligibilityReason = await (async () => {
    if (!isAutoApproveLabelChecked) return undefined;
    if (
      reviewflowPrContext.reviewflowPr.autoApprovedHeadSha === headSha &&
      isTargetingDefaultBranch(pullRequest.base)
    ) {
      return null;
    }
    return readAutoApproveLabelIneligibilityReason({
      context,
      pullRequest,
      config: autoApproveLabelConfig,
    });
  })();

  const awaitingHumanReviewReason = getAwaitingHumanReviewReason({
    approveOnLabel,
    repositoryName,
    labelNames,
    autoApproveLabelName,
    areCommitsAllMadeByBots:
      hasAutoApproveLabel && areCommitsAllMadeByBots(repoContext, commits),
    autoApproveLabelIneligibilityReason,
    areCommitsAllMadeByCommitAuthorsTeams:
      hasRestrictedApproveOnLabel &&
      areCommitsAllMadeByTeamMembers(repoContext, commits, commitAuthorsTeams),
  });

  const event = decideBotReview({
    botState,
    canStartApproving,
    hasHumanApproval,
    awaitingHumanReviewReason,
  });

  if (autoApproveLabelConfig !== undefined) {
    // persisted before the review, whose event reads it to update the status
    await persistAutoApprovedHeadSha({
      appContext,
      reviewflowPrContext,
      autoApprovedHeadSha:
        autoApproveLabelIneligibilityReason === null ? headSha : undefined,
    });
  }

  if (event === "APPROVE") {
    await context.octokit.rest.pulls.createReview(
      context.pullRequest({ event: "APPROVE" }),
    );
  } else if (event === "REQUEST_CHANGES") {
    await context.octokit.rest.pulls.createReview(
      context.pullRequest({
        event: "REQUEST_CHANGES",
        body: createAwaitingHumanReviewBody(awaitingHumanReviewReason!),
      }),
    );
  }

  return event;
};
