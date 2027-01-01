import type {
  AccountEmbed,
  SlackMessage,
  SlackSentMessage,
} from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import type { PostSlackMessageResult } from "../../context/slack/TeamSlack.ts";
import * as slackUtils from "../../slack/utils.ts";
import { ExcludesNullish } from "../../utils/Excludes.ts";
import {
  checkIfIsThisBot,
  checkIfUserIsBot,
} from "../../utils/github/isBotUser.ts";
import type { Approval } from "../../utils/github/pullRequest/resolveApproverReviewThreads.ts";
import { resolveApproverReviewThreads } from "../../utils/github/pullRequest/resolveApproverReviewThreads.ts";
import { getReviewsState } from "../../utils/github/pullRequest/reviews.ts";
import { createSlackMessageWithSecondaryBlock } from "../../utils/slack/createSlackMessageWithSecondaryBlock.ts";
import type { ProbotEvent } from "../probot-types.ts";
import { autoAssignBotPRToReviewer } from "./actions/autoAssignBotPRToReviewer.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { updateAfterReviewChange } from "./actions/updateAfterReviewChange.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
import { checkIsReadyToMerge } from "./utils/checkIsReadyToMerge.ts";
import type { ReviewflowPrContext } from "./utils/createPullRequestContext.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";
import { getReviewersAndReviewStates } from "./utils/getReviewersAndReviewStates.ts";
import { getRolesFromPullRequestAndReviewers } from "./utils/getRolesFromPullRequestAndReviewers.ts";

const getEmojiFromState = (state: string): string => {
  switch (state) {
    case "changes_requested":
      return "x";
    case "approved":
      return "white_check_mark";
    default:
      return "speech_balloon";
  }
};

interface ResolveApprovedThreadsParams {
  context: ProbotEvent<"pull_request_review.submitted">;
  appContext: AppContext;
  reviewflowPrContext: ReviewflowPrContext;
  approval: Approval;
}

/**
 * Removes the resolved threads from the stored list before the review status
 * is computed, so the conversation resolution step sees them resolved. Their
 * `resolved` webhooks then find nothing to change. A failure is logged: the
 * review is still processed.
 */
const resolveApprovedThreads = async ({
  context,
  appContext,
  reviewflowPrContext,
  approval,
}: ResolveApprovedThreadsParams): Promise<void> => {
  const { reviewflowPr } = reviewflowPrContext;
  try {
    const resolvedIds = await resolveApproverReviewThreads(
      context.octokit,
      { ...context.repo(), number: context.payload.pull_request.number },
      approval,
    );
    if (resolvedIds.length === 0 || !reviewflowPr.unresolvedThreads) return;

    const unresolvedThreads = reviewflowPr.unresolvedThreads.filter(
      (thread) => !resolvedIds.includes(thread.rootCommentId),
    );
    await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
      $set: { unresolvedThreads },
    });
    reviewflowPr.unresolvedThreads = unresolvedThreads;
  } catch (error) {
    context.log.error(
      { ...context.pullRequest(), err: error },
      "reviewSubmitted: could not resolve the approver's threads",
    );
  }
};

export default function reviewSubmitted(
  app: Probot,
  appContext: AppContext,
): void {
  /** whether a message was sent, and stored */
  const saveInDb = async (
    reviewId: number,
    accountEmbed: AccountEmbed,
    results: PostSlackMessageResult[],
    message: SlackMessage,
    reRequestReviewTexts?: SlackSentMessage["reRequestReviewTexts"],
  ): Promise<boolean> => {
    const filtered = results.filter(ExcludesNullish);
    if (filtered.length === 0) return false;

    await appContext.mongoStores.slackSentMessages.insertOne({
      type: "review-submitted",
      typeId: reviewId,
      message,
      account: accountEmbed,
      sentTo: filtered,
      ...(reRequestReviewTexts && { reRequestReviewTexts }),
    });
    return true;
  };

  createPullRequestHandler(
    app,
    appContext,
    "pull_request_review.submitted",
    (payload) => payload.pull_request,
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      const { payload } = context;

      const {
        user: reviewer,
        state,
        body,
        id: reviewId,
        commit_id: reviewCommitId,
        html_url: reviewUrl,
      } = payload.review;

      const { reviewers } = await getReviewersAndReviewStates(context);
      const { owner, ownerToNotify, assigneesNotOwner, assignees, followers } =
        getRolesFromPullRequestAndReviewers(pullRequest, reviewers, {
          excludeIds: [reviewer!.id],
        });
      const isReviewByOwner = owner!.login === reviewer!.login;

      if (!isReviewByOwner) {
        const merged = false;
        let mergeLink: string | null = null;
        let reRequestReview: { prId: string; link: string } | null = null;

        if (reviewflowPrContext && !repoContext.shouldIgnore) {
          if (state === "approved" && pullRequest.state === "open") {
            await resolveApprovedThreads({
              context,
              appContext,
              reviewflowPrContext,
              approval: {
                approverId: reviewer!.id,
                reviewId,
                commitId: reviewCommitId,
              },
            });
          }

          const [updatedPr, reviewsState] = await Promise.all([
            fetchPr(context, pullRequest.number),
            getReviewsState(context, pullRequest),
          ]);

          const [{ wasMerged }] = await Promise.all([
            updateAfterReviewChange(
              updatedPr,
              context,
              appContext,
              repoContext,
              reviewflowPrContext,
              reviewsState,
            ),
            reviewflowPrContext.reviewflowPr.flowDates &&
              appContext.mongoStores.prs.partialUpdateOne(
                reviewflowPrContext.reviewflowPr,
                { $set: { "flowDates.lastReviewSubmittedAt": new Date() } },
              ),
            autoAssignBotPRToReviewer({
              pullRequest: updatedPr,
              context,
              appContext,
              repoContext,
              reviewflowPrContext,
            }),
          ]);

          if (!checkIfIsThisBot(reviewer!)) {
            await syncAutoApproval({
              pullRequest: updatedPr,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
            });
          }

          if (
            !wasMerged &&
            checkIsReadyToMerge({
              pullRequest: updatedPr,
              reviewflowPr: reviewflowPrContext.reviewflowPr,
              automergeLabel: repoContext.labels["merge/automerge"],
            })
          ) {
            mergeLink = slackUtils.createMergeLink(
              reviewflowPrContext.reviewflowPr._id,
            );
          }

          // GitHub refuses to request a review from a bot
          if (
            state === "changes_requested" &&
            !checkIfUserIsBot(repoContext, reviewer!)
          ) {
            const { _id: prId } = reviewflowPrContext.reviewflowPr;
            reRequestReview = {
              prId,
              link: slackUtils.createRequestReviewLink(prId),
            };
          }
        }

        updateSlackHomeForPr(repoContext, pullRequest, {
          owners: true,
          otherUsers: [reviewer!],
        });

        const emoji = getEmojiFromState(state);

        const mention = repoContext.slack.mention(reviewer!);
        const prUrl = slackUtils.createPrLink(pullRequest, repoContext);
        const ownerMention = repoContext.slack.mention(owner!);

        const createMessage = (
          toOwner?: boolean,
          isAssignedTo?: boolean,
          reRequestReviewLink?: string,
        ): string => {
          const ownerPart = toOwner
            ? "your PR"
            : `${ownerMention}'s PR${
                isAssignedTo ? " you're assigned to" : ""
              }`;

          if (state === "changes_requested") {
            return `:${emoji}: ${mention} requests changes on ${ownerPart} ${prUrl}${
              reRequestReviewLink ? ` · ${reRequestReviewLink}` : ""
            }\n> ${slackUtils.escapeText(pullRequest.title)}`;
          }
          if (state === "approved") {
            return `${
              toOwner ? ":clap: " : ""
            }:${emoji}: ${mention} approves ${ownerPart} ${prUrl}${
              merged ? " and PR is merged :tada:" : ""
            }${
              mergeLink !== null && (toOwner || isAssignedTo)
                ? ` · ${mergeLink}`
                : ""
            }\n> ${slackUtils.escapeText(pullRequest.title)}`;
          }

          const commentLink = slackUtils.createLink(reviewUrl, "commented");
          return `:${emoji}: ${mention} ${commentLink} on ${ownerPart} ${prUrl}\n> ${slackUtils.escapeText(pullRequest.title)}`;
        };

        const slackifiedBody = body
          ? slackUtils.slackifyUntrustedMarkdown(body)
          : null;

        const messageToOwner = createSlackMessageWithSecondaryBlock(
          createMessage(true, true),
          slackifiedBody,
        );
        const messageToAssignee = createSlackMessageWithSecondaryBlock(
          createMessage(false, true),
          slackifiedBody,
        );
        const messageToFollower = createSlackMessageWithSecondaryBlock(
          createMessage(false),
          slackifiedBody,
        );

        /* added once commits are pushed, see syncReRequestReviewLinks */
        const toReRequestReviewTexts = (
          toOwner: boolean,
        ): SlackSentMessage["reRequestReviewTexts"] =>
          reRequestReview === null
            ? undefined
            : {
                withLink: createMessage(toOwner, true, reRequestReview.link),
                withoutLink: createMessage(toOwner, true),
              };

        const [isSentToOwner, isSentToAssignees] = await Promise.all([
          Promise.all(
            ownerToNotify
              ? [
                  repoContext.slack.postMessage(
                    "pr-review",
                    ownerToNotify,
                    messageToOwner,
                  ),
                ]
              : [],
          ).then((results) => {
            return saveInDb(
              reviewId,
              repoContext.accountEmbed,
              results,
              messageToOwner,
              toReRequestReviewTexts(true),
            );
          }),

          Promise.all(
            assigneesNotOwner!.map((assignee) => {
              return repoContext.slack.postMessage(
                "pr-review",
                assignee!,
                messageToAssignee,
              );
            }),
          ).then((results) => {
            return saveInDb(
              reviewId,
              repoContext.accountEmbed,
              results,
              messageToAssignee,
              toReRequestReviewTexts(false),
            );
          }),

          Promise.all(
            followers.map((follower) => {
              return repoContext.slack.postMessage(
                "pr-review-follow",
                follower,
                messageToFollower,
              );
            }),
          ).then((results) => {
            return saveInDb(
              reviewId,
              repoContext.accountEmbed,
              results,
              messageToFollower,
            );
          }),
        ]);

        if (
          reviewflowPrContext &&
          reRequestReview !== null &&
          (isSentToOwner || isSentToAssignees)
        ) {
          const { reviewflowPr } = reviewflowPrContext;
          const reRequestReviewMessages = [
            ...(reviewflowPr.reRequestReviewMessages ?? []),
            { reviewId, reviewerId: reviewer!.id, isLinkShown: false },
          ];
          reviewflowPr.reRequestReviewMessages = reRequestReviewMessages;
          await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
            $set: { reRequestReviewMessages },
          });
        }
      } else if (body) {
        const mention = repoContext.slack.mention(reviewer!);
        const prUrl = slackUtils.createPrLink(pullRequest, repoContext);
        const commentLink = slackUtils.createLink(reviewUrl, "commented");

        const message = createSlackMessageWithSecondaryBlock(
          `:speech_balloon: ${mention} ${commentLink} on their own PR ${prUrl}`,
          slackUtils.slackifyUntrustedMarkdown(body),
        );

        await Promise.all([
          Promise.all(
            assignees!
              .filter((assignee) => assignee!.id !== reviewer!.id)
              .map((assignee) => {
                return repoContext.slack.postMessage(
                  "pr-review",
                  assignee!,
                  message,
                );
              }),
          ).then((results) => {
            return saveInDb(
              reviewId,
              repoContext.accountEmbed,
              results,
              message,
            );
          }),

          Promise.all(
            followers
              .filter((follower) => follower.id !== reviewer!.id)
              .map((follower) => {
                return repoContext.slack.postMessage(
                  "pr-review-follow",
                  follower,
                  message,
                );
              }),
          ).then((results) => {
            return saveInDb(
              reviewId,
              repoContext.accountEmbed,
              results,
              message,
            );
          }),
        ]);
      }
    },
  );
}
