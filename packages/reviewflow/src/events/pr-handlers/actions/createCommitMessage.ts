import type { CommitCoAuthor, Options } from "@reviewflow/core";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import type { ParsedBody } from "./utils/body/parseBody";
import { parseBody } from "./utils/body/parseBody.ts";
import { formatCoAuthorTrailers } from "./utils/commitCoAuthors.ts";

const formatCommitNotes = (commitNotes: string | undefined): string =>
  commitNotes
    ? commitNotes
        // oxlint-disable-next-line regexp/no-super-linear-backtracking, regexp/no-misleading-capturing-group
        .replace(/^- (.*)\s*\([^)]+\)$/gm, "$1")
        .replace(/^Breaking Changes:\n/, "BREAKING CHANGE: ")
        .replace(/\n/g, "; ")
    : "";

interface CreateCommitMessageOptions {
  pullRequest: PullRequestWithDecentData;
  parsedBody: ParsedBody;
  options: Options;
  /**
   * github credits them in its default squash message, which the message
   * written here replaces
   */
  coAuthors?: readonly CommitCoAuthor[];
}

export const createCommitMessage = ({
  pullRequest,
  parsedBody,
  options,
  coAuthors,
}: CreateCommitMessageOptions): [string, string] => {
  return [
    `${pullRequest.title}${options.autoMergeWithSkipCi ? " [skip ci]" : ""} (#${
      pullRequest.number
    })`,
    [
      formatCommitNotes(parsedBody.commitNotes),
      formatCoAuthorTrailers(coAuthors),
    ]
      .filter(Boolean)
      .join("\n\n"),
  ];
};

interface CreateCommitMessageFromCommentBodyOptions {
  pullRequest: PullRequestWithDecentData;
  commentBody: string;
  defaultOptions: Options;
  coAuthors: readonly CommitCoAuthor[] | undefined;
}

export const createCommitMessageFromCommentBody = ({
  pullRequest,
  commentBody,
  defaultOptions,
  coAuthors,
}: CreateCommitMessageFromCommentBodyOptions): [string, string] => {
  const parsedBody = parseBody(commentBody, defaultOptions);
  return createCommitMessage({
    pullRequest,
    parsedBody,
    options: parsedBody.options,
    coAuthors,
  });
};
