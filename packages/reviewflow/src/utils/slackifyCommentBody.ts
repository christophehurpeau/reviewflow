import type { Block } from "@slack/web-api";
import type { RepoContext } from "../context/repoContext.ts";
import { slackifyUntrustedMarkdown } from "../slack/utils.ts";
import { createMrkdwnSectionBlock } from "./slack/createSlackMessageWithSecondaryBlock.ts";

export const slackifyCommentBody = (
  repoContext: RepoContext,
  body: string,
  multipleLines: boolean,
): Block[] => {
  // if (repoContext.config.experimentalFeatures?.betterSlackify) {
  //   return markdownToBlocks(
  //     body
  //       .replace("```suggestion", "_Suggested change:_\n```suggestion")
  //       .replace(
  //         "```suggestion\r\n```",
  //         `_Suggestion to remove line${multipleLines ? "s" : ""}._\n`,
  //       ),
  //   );
  // }
  return [
    createMrkdwnSectionBlock(
      slackifyUntrustedMarkdown(
        body
          .replace("```suggestion", "_Suggested change:_\n```suggestion")
          .replace(
            "```suggestion\r\n```",
            `_Suggestion to remove line${multipleLines ? "s" : ""}._\n`,
          )
          .slice(0, 2000),
      ),
    ),
  ];
};
