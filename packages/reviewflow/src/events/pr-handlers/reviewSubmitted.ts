import type { AccountEmbed, SlackMessage } from "@reviewflow/core";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import type { PostSlackMessageResult } from "../../context/slack/TeamSlack.ts";
import * as slackUtils from "../../slack/utils.ts";
import { ExcludesNullish } from "../../utils/Excludes.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import type { Approval } from "../../utils/github/pullRequest/resolveApproverReviewThreads.ts";
import { resolveApproverReviewThreads } from "../../utils/github/pullRequest/resolveApproverReviewThreads.ts";
import { getReviewsState } from "../../utils/github/pullRequest/reviews.ts";
import { createSlackMessageWithSecondaryBlock } from "../../utils/slack/createSlackMessageWithSecondaryBlock.ts";
import type { ProbotEvent } from "../probot-types.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { updateAfterReviewChange } from "./actions/updateAfterReviewChange.ts";
import { updateSlackHomeForPr } from "./actions/utils/updateSlackHome.ts";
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
  const saveInDb = async (
    reviewId: number,
    accountEmbed: AccountEmbed,
    results: PostSlackMessageResult[],
    message: SlackMessage,
  ): Promise<void> => {
    const filtered = results.filter(ExcludesNullish);
    if (filtered.length === 0) return;

    await appContext.mongoStores.slackSentMessages.insertOne({
      type: "review-submitted",
      typeId: reviewId,
      message,
      account: accountEmbed,
      sentTo: filtered,
    });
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

      const [{ reviewers }, reviewerGithubTeams] = await Promise.all([
        getReviewersAndReviewStates(context),
        repoContext.accountEmbed.type !== "Organization"
          ? []
          : repoContext.getGithubTeamsForMember(reviewer!.id),
      ]);
      const { owner, ownerToNotify, assigneesNotOwner, assignees, followers } =
        getRolesFromPullRequestAndReviewers(pullRequest, reviewers, {
          excludeIds: [reviewer!.id],
        });
      const isReviewByOwner = owner!.login === reviewer!.login;

      if (!isReviewByOwner) {
        const merged = false;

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

          await Promise.all([
            reviewflowPrContext.reviewflowPr.flowDates &&
              appContext.mongoStores.prs.partialUpdateOne(
                reviewflowPrContext.reviewflowPr,
                { $set: { "flowDates.lastReviewSubmittedAt": new Date() } },
              ),
            updateAfterReviewChange(
              updatedPr,
              context,
              appContext,
              repoContext,
              reviewflowPrContext,
              reviewsState,
            ),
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
        }

        const createTeamsRegex = () => {
          if (reviewerGithubTeams.length === 1) {
            return reviewerGithubTeams[0]?.id;
          }
          return `(${reviewerGithubTeams.map((team) => team.id).join("|")})`;
        };

        const [
          sentMessageRequestedReview,
          sentMessageRequestedReviewForReviewerTeams,
        ] = await Promise.all([
          appContext.mongoStores.slackSentMessages.findOne(
            {
              "account.id": repoContext.accountEmbed.id,
              "account.type": repoContext.accountEmbed.type,
              type: "review-requested",
              typeId: `${pullRequest.id}_${reviewer!.id}`,
            } as const,
            { created: -1 },
          ),
          reviewerGithubTeams.length > 0
            ? appContext.mongoStores.slackSentMessages.findAll(
                {
                  "account.id": repoContext.accountEmbed.id,
                  "account.type": repoContext.accountEmbed.type,
                  type: "review-requested",
                  typeId: {
                    $regex: `^${pullRequest.id}_${createTeamsRegex()}_`,
                  },
                } as const,
                { created: -1 },
              )
            : [],
        ]);

        updateSlackHomeForPr(repoContext, pullRequest, {
          owners: true,
          otherLogins: [
            reviewer!.login,
            ...sentMessageRequestedReviewForReviewerTeams.flatMap(
              ({ sentTo }) => sentTo.map(({ user }) => user.login),
            ),
          ],
        });

        const emoji = getEmojiFromState(state);

        if (
          sentMessageRequestedReview ||
          sentMessageRequestedReviewForReviewerTeams.length > 0
        ) {
          await Promise.all([
            ...(sentMessageRequestedReview
              ? [
                  ...sentMessageRequestedReview.sentTo.map((sentTo) => [
                    repoContext.slack.updateMessage(
                      sentTo.user,
                      sentTo.ts,
                      sentTo.channel,
                      {
                        ...sentMessageRequestedReview.message,
                        text: sentMessageRequestedReview.message.text
                          .split("\n")
                          .map((l) => `~${l}~`)
                          .join("\n"),
                      },
                    ),
                    repoContext.slack.addReaction(
                      sentTo.user,
                      sentTo.ts,
                      sentTo.channel,
                      emoji,
                    ),
                  ]),
                  appContext.mongoStores.slackSentMessages.deleteOne(
                    sentMessageRequestedReview,
                  ),
                ]
              : []),
            ...sentMessageRequestedReviewForReviewerTeams.flatMap(
              (sentMessageRequestedReviewForReviewerTeam) => [
                ...sentMessageRequestedReviewForReviewerTeam.sentTo.map(
                  (sentTo) => [
                    repoContext.slack.updateMessage(
                      sentTo.user,
                      sentTo.ts,
                      sentTo.channel,
                      {
                        ...sentMessageRequestedReviewForReviewerTeam.message,
                        text: sentMessageRequestedReviewForReviewerTeam.message.text
                          .split("\n")
                          .map((l) => `~${l}~`)
                          .join("\n"),
                      },
                    ),
                    repoContext.slack.addReaction(
                      sentTo.user,
                      sentTo.ts,
                      sentTo.channel,
                      emoji,
                    ),
                  ],
                ),
                appContext.mongoStores.slackSentMessages.deleteOne(
                  sentMessageRequestedReviewForReviewerTeam,
                ),
              ],
            ),
          ]);
        }

        const mention = repoContext.slack.mention(reviewer!.login);
        const prUrl = slackUtils.createPrLink(pullRequest, repoContext);
        const ownerMention = repoContext.slack.mention(owner!.login);

        const createMessage = (
          toOwner?: boolean,
          isAssignedTo?: boolean,
        ): string => {
          const ownerPart = toOwner
            ? "your PR"
            : `${ownerMention}'s PR${
                isAssignedTo ? " you're assigned to" : ""
              }`;

          if (state === "changes_requested") {
            return `:${emoji}: ${mention} requests changes on ${ownerPart} ${prUrl}\n> ${slackUtils.escapeText(pullRequest.title)}`;
          }
          if (state === "approved") {
            return `${
              toOwner ? ":clap: " : ""
            }:${emoji}: ${mention} approves ${ownerPart} ${prUrl}${
              merged ? " and PR is merged :tada:" : ""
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

        await Promise.all([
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
      } else if (body) {
        const mention = repoContext.slack.mention(reviewer!.login);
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
