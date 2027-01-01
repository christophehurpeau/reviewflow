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

/** Code span: a backtick in `text` would end it early. */
export const createInlineCode = (text: string): string =>
  `\`${escapeText(text.replaceAll("`", "'"))}\``;

// a private-use character, which markdown reads as a letter and never decodes
const LESS_THAN_PLACEHOLDER = "";
const ENCODED_LESS_THAN_PLACEHOLDER = encodeURI(LESS_THAN_PLACEHOLDER);
// the named references are the only ones whose character includes `<`
const LESS_THAN_IN_MARKDOWN = /<|&(?:lt|LT|nvlt|#0*60|#[xX]0*3[cC]);/g;

/** parsing takes a time quadratic in the length */
const MARKDOWN_MAX_LENGTH = 2000;

/**
 * Slack reads any `<` as the start of a mention, `<!here>` or a link.
 * slackify-markdown copies raw html and code as is, keeps `<@U…>` and `<#C…>`
 * in text on purpose, and writes a link url holding a `%xx` without encoding
 * it, after markdown decoded its `&lt;` into `<`. So every way to write `<` in
 * the body becomes a character markdown never decodes, written back as
 * `&lt;`: the only `<` left are the ones opening the links slackify writes.
 * A markdown autolink (`<https://…>`) is shown as plain text.
 */
export const slackifyUntrustedMarkdown = (markdown: string): string =>
  slackifyMarkdown(
    markdown
      .slice(0, MARKDOWN_MAX_LENGTH)
      .replace(LESS_THAN_IN_MARKDOWN, LESS_THAN_PLACEHOLDER),
  )
    .replaceAll(ENCODED_LESS_THAN_PLACEHOLDER, "%3C")
    .replaceAll(LESS_THAN_PLACEHOLDER, "&lt;");

export const createLink = (url: string, text: string): string => {
  return `<${url}|${escapeText(text || "")}>`;
};

/**
 * `createInlineCode` linking to a url anyone able to report a check chose: only
 * http(s), and none of the characters ending the link or opening another
 * control sequence. Without a usable url, the code span alone.
 */
export const createInlineCodeLink = (
  url: string | null | undefined,
  text: string,
): string => {
  const code = createInlineCode(text);
  const parsedUrl = url ? URL.parse(url) : null;
  if (parsedUrl?.protocol !== "https:" && parsedUrl?.protocol !== "http:") {
    return code;
  }

  const safeUrl = escapeText(parsedUrl.href.replaceAll("|", "%7C"));
  return `<${safeUrl}|${code}>`;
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
 * For a reviewer asked again: the webapp's review tab, on the files changed
 * since their last review.
 */
export const createReviewChangesLink = (
  repoFullName: string,
  prNumber: number,
): string =>
  createLink(
    webappUrl(`/pr/${repoFullName}/${prNumber}?tab=review&scope=since`),
    "Review changes",
  );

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

/** Same as the review: the webapp asks why, then posts it as the reviewer. */
export const createDeclineReviewLink = (prId: string): string =>
  createLink(
    webappUrl(`/decline-review?prId=${encodeURIComponent(prId)}`),
    "Decline",
  );

/** Same as the review: the webapp merges as the signed-in user, once they confirm. */
export const createMergeLink = (prId: string): string =>
  createLink(webappUrl(`/merge?prId=${encodeURIComponent(prId)}`), "Merge");

/** Same again: the webapp asks for the reviews as the signed-in user. */
export const createRequestReviewLink = (prId: string): string =>
  createLink(
    webappUrl(`/request-review?prId=${encodeURIComponent(prId)}`),
    "Re-request review",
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
  if (isSender) return "their own PR";

  const owner = pullRequest.user;
  const ownerMention = !owner ? "unknown" : repoContext.slack.mention(owner);

  return `${ownerMention}'s PR${isAssigned ? " you're assigned to" : ""}`;
};
