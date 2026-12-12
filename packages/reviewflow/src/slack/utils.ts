import { slackifyMarkdown } from "slackify-markdown";
import type { RepoContext } from "../context/repoContext";
import type { CommitFromRestEndpoint } from "../events/commit-handlers/utils/fetchCommit";
import type {
  PullRequestFromRestEndpoint,
  PullRequestWithDecentData,
} from "../events/pr-handlers/utils/PullRequestData";
import { webappUrl } from "../webappUrl.ts";

// https://api.slack.com/reference/surfaces/formatting#escaping
export const escapeText = (text: string): string => {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
};

/**
 * slackify-markdown copies raw html and code as is, and keeps `<@U…>` and
 * `<#C…>` in text on purpose, so `<!here>`, a mention or `<url|label>` in a
 * GitHub body would reach Slack as a live mention or link. Written as an
 * entity, `<` is read back by markdown as text, which slackify escapes except
 * for mentions; the links slackify writes start with a url, never `@` or `#`.
 * A markdown autolink (`<https://…>`) is then shown as plain text.
 */
export const slackifyUntrustedMarkdown = (markdown: string): string =>
  slackifyMarkdown(markdown.replaceAll("<", "&lt;")).replace(
    /<(?=[@#])/g,
    "&lt;",
  );

export const createLink = (url: string, text: string): string => {
  return `<${url}|${escapeText(text || "")}>`;
};

export const createPrLink = (
  pr: { html_url: string; number: number },
  repoContext: RepoContext,
): string => {
  return createLink(
    pr.html_url,
    `${repoContext.repoEmoji ? `${repoContext.repoEmoji} ` : ""}${
      repoContext.repoFullName
    }#${pr.number}`,
  );
};

/**
 * Slack cannot submit the review itself: it would have to act as the reviewer,
 * whose github token only ever exists in the webapp's session. The link opens
 * the webapp, where the reviewer confirms, then goes on to the pull request.
 */
export const createStartReviewLink = (prId: string): string =>
  createLink(
    webappUrl(`/start-review?prId=${encodeURIComponent(prId)}`),
    "Start the review",
  );

export const createPrChangesInformationFromPullRequestRest = (
  pr: PullRequestFromRestEndpoint,
): string | null => {
  if (!("changed_files" in pr) || pr.changed_files == null) return null;
  return `${pr.changed_files} file${
    pr.changed_files > 1 ? "s" : ""
  } changed (+${pr.additions} -${pr.deletions})`;
};

export const createCommitLink = (
  commit: CommitFromRestEndpoint,
  repoContext: RepoContext,
): string => {
  return createLink(
    commit.html_url,
    `${repoContext.repoEmoji ? `${repoContext.repoEmoji} ` : ""}${
      repoContext.repoFullName
    }#${commit.sha}`,
  );
};

export interface CreateOwnerPartOptions {
  isOwner?: boolean;
  isAssigned?: boolean;
  isSender?: boolean;
}

export const createOwnerPart = (
  repoContext: RepoContext,
  pullRequest: PullRequestWithDecentData,
  { isOwner, isAssigned, isSender }: CreateOwnerPartOptions,
): string => {
  if (isOwner) return "your PR";
  if (isSender) return "his/her PR";

  const owner = pullRequest.user;
  const ownerMention = !owner
    ? "unknown"
    : repoContext.slack.mention(owner.login);

  return `${ownerMention}'s PR${isAssigned ? " you're assigned to" : ""}`;
};
