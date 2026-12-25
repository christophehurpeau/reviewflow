import type { ReviewflowPr } from "../mongo.ts";

type CommitMessage = NonNullable<ReviewflowPr["autoMergeCommitMessage"]>;

/**
 * The commit message the bot expects once the skip-ci label is on the pull
 * request, from the one stored before the bot heard of the label: `[skip ci]`
 * sits between the title and the number, as in the bot's
 * `createCommitMessage`. Unchanged when the message has it already.
 */
export const skipCiCommitMessage = (
  { title, body }: CommitMessage,
  prNumber: number,
): CommitMessage => {
  const numberSuffix = ` (#${prNumber})`;
  const skipCiSuffix = ` [skip ci]${numberSuffix}`;
  if (title.endsWith(skipCiSuffix)) return { title, body };
  const titleWithoutNumber = title.endsWith(numberSuffix)
    ? title.slice(0, -numberSuffix.length)
    : title;
  return { title: `${titleWithoutNumber}${skipCiSuffix}`, body };
};
