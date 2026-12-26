import type { Probot } from "probot";
import { catchExceptedErrors } from "../../ExpectedError.ts";
import type { AppContext } from "../../context/AppContext.ts";
import { obtainRepoContext } from "../../context/repoContext.ts";
import * as slackUtils from "../../slack/utils.ts";
import { ExcludesNullish } from "../../utils/Excludes.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import { parseMentions } from "../../utils/github/parseMentions.ts";
import { createSlackMessageWithSecondaryBlock } from "../../utils/slack/createSlackMessageWithSecondaryBlock.ts";
import { slackifyCommentBody } from "../../utils/slackifyCommentBody.ts";
import {
  deleteSlackSentMessages,
  updateSlackSentMessages,
} from "../pr-handlers/actions/utils/slackUtils.ts";

/**
 * Comments of real issues only: GitHub sends the ones of a pull request with
 * the same events, which `pr-handlers` handle.
 */
export default function issueComment(
  app: Probot,
  appContext: AppContext,
): void {
  app.on("issue_comment.created", (context) =>
    catchExceptedErrors(async () => {
      const { issue, comment } = context.payload;
      const commentUser = comment.user;
      if (issue.pull_request || !commentUser || !comment.body) return;
      if (checkIfIsThisBot(commentUser)) return;

      const mentions = parseMentions(comment.body);
      if (mentions.length === 0) return;

      const users = await appContext.mongoStores.users.findAll({
        login: { $in: mentions },
      });
      const mentioned = users.filter((user) => user._id !== commentUser.id);
      if (mentioned.length === 0) return;

      const repoContext = await obtainRepoContext(appContext, context);

      const message = createSlackMessageWithSecondaryBlock(
        `:speech_balloon: ${repoContext.slack.mention(
          commentUser.login,
        )} ${slackUtils.createLink(
          comment.html_url,
          "mentioned you",
        )} in issue ${slackUtils.createPrLink(
          issue,
          repoContext,
        )}\n> ${slackUtils.escapeText(issue.title)}`,
        slackifyCommentBody(repoContext, comment.body, false),
      );

      const results = await Promise.all(
        mentioned.map((user) =>
          repoContext.slack.postMessage(
            "issue-comment-mention",
            { id: user._id, login: user.login, type: user.type },
            message,
          ),
        ),
      );
      const sentTo = results.filter(ExcludesNullish);
      if (sentTo.length === 0) return;

      await appContext.mongoStores.slackSentMessages.insertOne({
        type: "issue-comment",
        typeId: comment.id,
        message,
        account: repoContext.accountEmbed,
        sentTo,
      });
    }),
  );

  app.on(["issue_comment.edited", "issue_comment.deleted"], (context) =>
    catchExceptedErrors(async () => {
      const { action, issue, comment } = context.payload;
      if (issue.pull_request) return;

      const repoContext = await obtainRepoContext(appContext, context);
      const sentMessage = {
        type: "issue-comment",
        typeId: comment.id,
      } as const;

      if (action === "deleted") {
        await deleteSlackSentMessages(appContext, repoContext, sentMessage);
        return;
      }

      await updateSlackSentMessages(appContext, repoContext, {
        ...sentMessage,
        partialMessage: {
          secondaryBlocks: slackifyCommentBody(
            repoContext,
            comment.body || "",
            false,
          ),
        },
      });
    }),
  );
}
