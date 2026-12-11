import type { Options } from "@reviewflow/core";
import type { PullRequestWithDecentData } from "../utils/PullRequestData";
import type { ParsedBody } from "./utils/body/parseBody";
import { parseBody } from "./utils/body/parseBody.ts";

interface CreateCommitMessageOptions {
  pullRequest: PullRequestWithDecentData;
  parsedBody: ParsedBody;
  options: Options;
}

export const createCommitMessage = ({
  pullRequest,
  parsedBody,
  options,
}: CreateCommitMessageOptions): [string, string] => {
  return [
    `${pullRequest.title}${options.autoMergeWithSkipCi ? " [skip ci]" : ""} (#${
      pullRequest.number
    })`,
    parsedBody.commitNotes
      ? parsedBody.commitNotes
          // oxlint-disable-next-line regexp/no-super-linear-backtracking, regexp/no-misleading-capturing-group
          .replace(/^- (.*)\s*\([^)]+\)$/gm, "$1")
          .replace(/^Breaking Changes:\n/, "BREAKING CHANGE: ")
          .replace(/\n/g, "; ")
      : "",
  ];
};

interface CreateCommitMessageFromCommentBodyOptions {
  pullRequest: PullRequestWithDecentData;
  commentBody: string;
  defaultOptions: Options;
}

export const createCommitMessageFromCommentBody = ({
  pullRequest,
  commentBody,
  defaultOptions,
}: CreateCommitMessageFromCommentBodyOptions): [string, string] => {
  const parsedBody = parseBody(commentBody, defaultOptions);
  return createCommitMessage({
    pullRequest,
    parsedBody,
    options: parsedBody.options,
  });
};
